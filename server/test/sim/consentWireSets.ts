// The start consent's wire deciders' mutant sets (Overlord auto-start PR 4, plan `docs/superpowers/plans/2026-12-05-overlord-auto-start-pr4.md`
// Task 2; floors rule D-8217: one MUTANT_SETS entry and one floor each, every floor 1). Four pure deciders of
// server/src/coord/overlordConsent.ts, each run against the cases below over the mutated copy:
//   consentStartValuesOf (the one class-and-set rule, F9), consentWireOf, consentProposalOf, consentStartsWithOf.
// Registered in mutation-floors.test.ts's MUTANT_SETS with a floor each in mutation-floors.json (both held by another session:
// a packet carries the four keys). The same cases run against the real module in `overlord-consent-wire.test.ts`.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { ConsentRead, ConsentValues } from '../../src/coord/overlordConsent.js';
import { afacts, limit } from './designationSets.js';
import type { MutantSet, SuiteCase } from './mutate.js';

const MODULE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/coord/overlordConsent.ts');
export const CONSENT_START_VALUES_OF_KEY = 'server/src/coord/overlordConsent.ts#consentStartValuesOf';
export const CONSENT_WIRE_OF_KEY = 'server/src/coord/overlordConsent.ts#consentWireOf';
export const CONSENT_PROPOSAL_OF_KEY = 'server/src/coord/overlordConsent.ts#consentProposalOf';
export const CONSENT_STARTS_WITH_OF_KEY = 'server/src/coord/overlordConsent.ts#consentStartsWithOf';

export type ConsentModule = typeof import('../../src/coord/overlordConsent.js');
type M = ConsentModule;

// ------------------------------------------------------------------------------------------------------------ fixtures

const V: ConsentValues = { opKey: 'op-1', model: 'fable', accountPools: { pools: ['pool-b', 'pool-a'], untagged: false }, lanes: ['continuity', 'launch-profile'] };
const W = { model: V.model, accountPools: V.accountPools, lanes: V.lanes };
const LIVE = { designatedTerm: 1, model: 'opus', accountPools: { pools: ['pool-a'], untagged: true } } as const;
const NEVER_LIVE = { designatedTerm: 0, model: 'opus', accountPools: { pools: ['pool-a'], untagged: true } } as const;
const ON: ConsentRead = { word: 'on', values: V, tryAgainAt: null };
const OFF: ConsentRead = { word: 'off', values: V };
const NEVER: ConsentRead = { word: 'unconfirmed', why: 'never' };
const HELD: ConsentRead = { word: 'unconfirmed', why: 'held', values: V };
const UNMEASURED: ConsentRead = { word: 'unmeasured', detail: 'the consent row could not be read' };
const PROPOSAL = { model: 'opus', accountPools: { pools: ['pool-a', 'pool-b'], untagged: false } } as const;

// ------------------------------------------------------------------------------------------------ consentStartValuesOf

export function consentStartValuesOfCases(mod: M): Record<string, SuiteCase> {
  const values = { model: 'fable', accountPools: { pools: ['pool-c'], untagged: false } } as const;
  return {
    'values: no row answers the consent\'s values': () => { expect(mod.consentStartValuesOf(null, values)).toEqual(values); },
    'values: a row never made live answers the consent\'s values': () => { expect(mod.consentStartValuesOf(NEVER_LIVE, values)).toEqual(values); },
    'values: a row gone live answers its own class and set': () => {
      expect(mod.consentStartValuesOf(LIVE, values)).toEqual({ model: 'opus', accountPools: { pools: ['pool-a'], untagged: true } });
    },
    'values: a later term is live too': () => {
      expect(mod.consentStartValuesOf({ ...LIVE, designatedTerm: 7 }, values)).toMatchObject({ model: 'opus' });
    },
    'values: the answer is the class and set only': () => {
      expect(Object.keys(mod.consentStartValuesOf(LIVE, { ...values, lanes: ['continuity'] } as typeof values)).sort()).toEqual(['accountPools', 'model']);
      expect(Object.keys(mod.consentStartValuesOf(null, { ...values, opKey: 'x' } as typeof values)).sort()).toEqual(['accountPools', 'model']);
    },
  };
}

// ------------------------------------------------------------------------------------------------------------ consentWireOf

export function consentWireOfCases(mod: M): Record<string, SuiteCase> {
  return {
    'wire: on carries the values without the key, and no Try again waiting': () => {
      expect(mod.consentWireOf(ON)).toEqual({ word: 'on', values: W, tryAgainPending: false });
    },
    'wire: on with a Try again waiting is pending, whatever its time (0 included)': () => {
      expect(mod.consentWireOf({ word: 'on', values: V, tryAgainAt: 5 })).toMatchObject({ tryAgainPending: true });
      expect(mod.consentWireOf({ word: 'on', values: V, tryAgainAt: 0 })).toMatchObject({ tryAgainPending: true });
    },
    'wire: off carries the values without the key': () => { expect(mod.consentWireOf(OFF)).toEqual({ word: 'off', values: W }); },
    'wire: unconfirmed never carries nothing more': () => { expect(mod.consentWireOf(NEVER)).toEqual({ word: 'unconfirmed', why: 'never' }); },
    'wire: unconfirmed held carries the values without the key': () => {
      expect(mod.consentWireOf(HELD)).toEqual({ word: 'unconfirmed', why: 'held', values: W });
    },
    'wire: unmeasured carries the detail': () => {
      expect(mod.consentWireOf(UNMEASURED)).toEqual({ word: 'unmeasured', detail: 'the consent row could not be read' });
    },
    'wire: no arm leaks the record\'s key': () => {
      for (const r of [ON, OFF, HELD]) expect(JSON.stringify(mod.consentWireOf(r))).not.toContain('op-1');
    },
  };
}

// ---------------------------------------------------------------------------------------------------------- consentProposalOf

/** The roster's healthy limits, each case laying its own over them (lane-off stays switched off). */
const healthy = (over: Record<string, ReturnType<typeof limit>> = {}) => ({
  'lane-a': limit(), 'lane-b': limit(), 'lane-c': limit(), 'lane-d': limit(), 'lane-pay': limit(), 'lane-off': limit({ disabled: true }), ...over,
});

/** The fixture roster with no account declaring a pool. */
const untaggedRoster = () => {
  const base = afacts().roster;
  return { ...base, accounts: base.accounts.map((a) => ({ ...a, pool: null })) };
};

export function consentProposalOfCases(mod: M): Record<string, SuiteCase> {
  return {
    'proposal: unread facts propose nothing': () => { expect(mod.consentProposalOf(null)).toBeNull(); },
    'proposal: every pool holding a counted account, in roster order, opus, no untagged': () => {
      expect(mod.consentProposalOf(afacts(healthy()))).toEqual(PROPOSAL);
    },
    'proposal: a pool whose accounts are all signed out is left out': () => {
      expect(mod.consentProposalOf(afacts(healthy({ 'lane-b': limit({ authDead: true }) })))).toEqual({ model: 'opus', accountPools: { pools: ['pool-a'], untagged: false } });
    },
    'proposal: a pool is named once however many counted accounts hold it': () => {
      const p = mod.consentProposalOf(afacts(healthy()));
      expect(p?.accountPools.pools.filter((x) => x === 'pool-a')).toHaveLength(1);
    },
    'proposal: one counted account of a pool is enough, and the order is the roster\'s, not the names\'': () => {
      expect(mod.consentProposalOf(afacts(healthy({ 'lane-a': limit({ authDead: true }) })))?.accountPools.pools).toEqual(['pool-b', 'pool-a']);
    },
    'proposal: a switched-off account counts nowhere': () => {
      expect(mod.consentProposalOf(afacts(healthy({ 'lane-a': limit({ disabled: true }), 'lane-c': limit({ disabled: true }) })))?.accountPools.pools).toEqual(['pool-b']);
    },
    // C84: "It leaves untagged accounts out when pools exist" (review of #4358: the earlier rule read "no pool holds a counted
    // account", which proposed the untagged accounts whenever the tagged ones were signed out or unmeasured).
    'proposal: pools that exist but hold no counted account propose the empty set, never the untagged accounts': () => {
      const dead = healthy({ 'lane-a': limit({ authDead: true }), 'lane-b': limit({ authDead: true }), 'lane-c': limit({ authDead: true }) });
      expect(mod.consentProposalOf(afacts(dead))).toEqual({ model: 'opus', accountPools: { pools: [], untagged: false } });
    },
    'proposal: with no pool tagged at all the set is the untagged accounts only': () => {
      const roster = untaggedRoster();
      expect(mod.consentProposalOf(afacts(healthy(), { roster }))).toEqual({ model: 'opus', accountPools: { pools: [], untagged: true } });
    },
    'proposal: a pool tagged only centrally still counts as tagged': () => {
      const roster = untaggedRoster();
      const edges = new Map<string, readonly string[]>([['lane-d', ['pool-z']]]);
      const dead = healthy({ 'lane-d': limit({ authDead: true }) });
      expect(mod.consentProposalOf(afacts(dead, { roster, edges }))?.accountPools).toEqual({ pools: [], untagged: false });
    },
    'proposal: an account\'s central pools override its declared one, in roster order': () => {
      const edges = new Map<string, readonly string[]>([['lane-a', ['pool-z']], ['lane-b', ['pool-y', 'pool-x']]]);
      expect(mod.consentProposalOf(afacts(healthy(), { edges }))?.accountPools).toEqual({ pools: ['pool-z', 'pool-y', 'pool-x', 'pool-a'], untagged: false });
    },
    'proposal: the class is opus: an unmeasured Fable lane does not empty it': () => {
      expect(mod.consentProposalOf(afacts(healthy()))?.accountPools.pools).toEqual(['pool-a', 'pool-b']);
    },
  };
}

// --------------------------------------------------------------------------------------------------------- consentStartsWithOf

export function consentStartsWithOfCases(mod: M): Record<string, SuiteCase> {
  const CONSENT = { model: 'fable', accountPools: V.accountPools, from: 'consent' };
  const ROW = { model: 'opus', accountPools: { pools: ['pool-a'], untagged: true }, from: 'row' };
  const PROP = { ...PROPOSAL, from: 'proposal' };
  return {
    'startsWith: a row gone live answers its own, whatever the consent reads': () => {
      for (const r of [ON, OFF, NEVER, HELD, UNMEASURED]) expect([r.word, mod.consentStartsWithOf(LIVE, r, PROPOSAL)]).toEqual([r.word, ROW]);
    },
    'startsWith: a row gone live answers its own even with no proposal': () => { expect(mod.consentStartsWithOf(LIVE, NEVER, null)).toEqual(ROW); },
    'startsWith: no row and the consent on answers the consent\'s': () => { expect(mod.consentStartsWithOf(null, ON, PROPOSAL)).toEqual(CONSENT); },
    'startsWith: a row never made live and the consent on answers the consent\'s': () => { expect(mod.consentStartsWithOf(NEVER_LIVE, ON, PROPOSAL)).toEqual(CONSENT); },
    'startsWith: a held consent answers the consent\'s': () => {
      expect(mod.consentStartsWithOf(null, HELD, PROPOSAL)).toEqual(CONSENT);
      expect(mod.consentStartsWithOf(NEVER_LIVE, HELD, null)).toEqual(CONSENT);
    },
    'startsWith: the consent off, never confirmed or unmeasured answers the proposal': () => {
      for (const r of [OFF, NEVER, UNMEASURED]) {
        expect([r.word, mod.consentStartsWithOf(null, r, PROPOSAL)]).toEqual([r.word, PROP]);
        expect([r.word, mod.consentStartsWithOf(NEVER_LIVE, r, PROPOSAL)]).toEqual([r.word, PROP]);
      }
    },
    'startsWith: nothing known is null': () => {
      for (const r of [OFF, NEVER, UNMEASURED]) expect([r.word, mod.consentStartsWithOf(null, r, null)]).toEqual([r.word, null]);
    },
    'startsWith: the answer carries no key of the record or the row': () => {
      expect(Object.keys(mod.consentStartsWithOf(null, ON, null) ?? {}).sort()).toEqual(['accountPools', 'from', 'model']);
      expect(Object.keys(mod.consentStartsWithOf(LIVE, ON, null) ?? {}).sort()).toEqual(['accountPools', 'from', 'model']);
    },
  };
}

// ------------------------------------------------------------------------------------------------------------- the sets

const set = (cases: (mod: M) => Record<string, SuiteCase>, mutants: MutantSet<M>['mutants']): MutantSet<M> =>
  ({ modulePath: MODULE, mutants, suite: cases });

const START_VALUES_SRC = 'const source = row === null || row.designatedTerm === 0 ? values : row;';

export const CONSENT_START_VALUES_OF_SET = set(consentStartValuesOfCases, [
  { id: 'SV-1 a row never made live takes the row\'s', old: START_VALUES_SRC, new: 'const source = row === null ? values : row;' },
  { id: 'SV-2 an absent row is read', old: START_VALUES_SRC, new: 'const source = row.designatedTerm === 0 ? values : row;' },
  { id: 'SV-3 the rule inverted', old: START_VALUES_SRC, new: 'const source = row === null || row.designatedTerm === 0 ? row ?? values : values;' },
  { id: 'SV-4 only term 1 is live', old: START_VALUES_SRC, new: 'const source = row === null || row.designatedTerm !== 1 ? values : row;' },
  { id: 'SV-5 always the consent\'s', old: START_VALUES_SRC, new: 'const source = values;' },
  { id: 'SV-6 always the row\'s', old: START_VALUES_SRC, new: 'const source = row ?? values;' },
  { id: 'SV-7 the whole source answered', old: 'return { model: source.model, accountPools: source.accountPools };', new: 'return source;' },
  { id: 'SV-8 the class from the consent', old: 'return { model: source.model, accountPools: source.accountPools };', new: 'return { model: values.model, accountPools: source.accountPools };' },
  { id: 'SV-9 the set from the consent', old: 'return { model: source.model, accountPools: source.accountPools };', new: 'return { model: source.model, accountPools: values.accountPools };' },
]);

export const CONSENT_WIRE_OF_SET = set(consentWireOfCases, [
  { id: 'WO-1 the on arm leaks the record', old: "return { word: 'on', values: valuesOf(read.values), tryAgainPending: read.tryAgainAt !== null };",
    new: "return { word: 'on', values: read.values, tryAgainPending: read.tryAgainAt !== null };" },
  { id: 'WO-2 a waiting Try again read inverted', old: 'tryAgainPending: read.tryAgainAt !== null', new: 'tryAgainPending: read.tryAgainAt === null' },
  { id: 'WO-3 a Try again at 0 is not waiting', old: 'tryAgainPending: read.tryAgainAt !== null', new: 'tryAgainPending: read.tryAgainAt !== null && read.tryAgainAt > 0' },
  { id: 'WO-4 Try again never pending', old: 'tryAgainPending: read.tryAgainAt !== null', new: 'tryAgainPending: false' },
  { id: 'WO-5 Try again always pending', old: 'tryAgainPending: read.tryAgainAt !== null', new: 'tryAgainPending: true' },
  { id: 'WO-6 the off arm carries no values', old: "return { word: 'off', values: valuesOf(read.values) };", new: "return { word: 'off', values: valuesOf({ ...read.values, lanes: [] }) };" },
  { id: 'WO-7 the off arm reads as on', old: "if (read.word === 'off') return { word: 'off', values: valuesOf(read.values) };",
    new: "if (read.word === 'off') return { word: 'on', values: valuesOf(read.values), tryAgainPending: false };" },
  { id: 'WO-8 the unmeasured detail dropped', old: "return { word: 'unmeasured', detail: read.detail };", new: "return { word: 'unmeasured', detail: '' };" },
  { id: 'WO-9 a held consent reads as never', old: "return { word: 'unconfirmed', why: 'held', values: valuesOf(read.values) };", new: "return { word: 'unconfirmed', why: 'never' };" },
  { id: 'WO-10 a never-confirmed consent reads as held', old: "if (read.why === 'never') return { word: 'unconfirmed', why: 'never' };",
    new: "if (read.why === 'never') return { word: 'unconfirmed', why: 'held', values: { model: 'opus', accountPools: { pools: [], untagged: false }, lanes: [] } };" },
  { id: 'WO-11 the values lose their lanes', old: 'lanes: v.lanes });', new: 'lanes: [] });' },
  { id: 'WO-12 the values lose their set', old: 'accountPools: v.accountPools, lanes: v.lanes', new: 'accountPools: { pools: [], untagged: false }, lanes: v.lanes' },
  { id: 'WO-13 the values lose their class', old: '=> ({ model: v.model, accountPools', new: "=> ({ model: 'opus' as const, accountPools" },
]);

export const CONSENT_PROPOSAL_OF_SET = set(consentProposalOfCases, [
  { id: 'PR-1 unread facts propose', old: '  if (f === null) return null;\n', new: '' },
  { id: 'PR-2 every pool proposed, counted or not', old: '    if (!counted.has(a.id)) continue;\n', new: '' },
  { id: 'PR-3 a pool named once per account', old: 'if (!pools.includes(name)) pools.push(name);', new: 'pools.push(name);' },
  { id: 'PR-4 the class is fable', old: "overlordAccounts({ pools: tagged, untagged: false }, 'opus', f)", new: "overlordAccounts({ pools: tagged, untagged: false }, 'fable', f)" },
  { id: 'PR-5 the proposal\'s class is fable', old: "return { model: 'opus', accountPools: { pools, untagged: tagged.length === 0 } };", new: "return { model: 'fable', accountPools: { pools, untagged: tagged.length === 0 } };" },
  { id: 'PR-6 untagged never proposed', old: 'untagged: tagged.length === 0', new: 'untagged: false' },
  { id: 'PR-7 untagged always proposed', old: 'untagged: tagged.length === 0', new: 'untagged: true' },
  { id: 'PR-8 untagged read inverted', old: 'untagged: tagged.length === 0', new: 'untagged: tagged.length !== 0' },
  { id: 'PR-8b untagged read from the counted pools (the earlier rule)', old: 'untagged: tagged.length === 0', new: 'untagged: pools.length === 0' },
  { id: 'PR-9 no pool is gathered to ask the count', old: 'if (p.state === \'tagged\') for (const name of p.pools) if (!tagged.includes(name)) tagged.push(name);', new: '' },
  { id: 'PR-10 the pools in alphabetical order', old: 'return { model: \'opus\', accountPools: { pools, untagged', new: 'return { model: \'opus\', accountPools: { pools: [...pools].sort(), untagged' },
  { id: 'PR-11 the declared pool only, central edges ignored', old: 'const p = resolvedAccountPool(a.id, a, f.edges);\n    if (p.state === \'tagged\') for (const name of p.pools) if (!pools.includes(name))',
    new: 'const p = resolvedAccountPool(a.id, a, new Map());\n    if (p.state === \'tagged\') for (const name of p.pools) if (!pools.includes(name))' },
]);

export const CONSENT_STARTS_WITH_OF_SET = set(consentStartsWithOfCases, [
  { id: 'SW-1 a row never made live is read as live', old: 'if (row !== null && row.designatedTerm > 0) {', new: 'if (row !== null && row.designatedTerm >= 0) {' },
  { id: 'SW-2 any row is live', old: 'if (row !== null && row.designatedTerm > 0) {', new: 'if (row !== null) {' },
  { id: 'SW-3 no row is live', old: 'if (row !== null && row.designatedTerm > 0) {', new: 'if (false) {' },
  { id: 'SW-4 a live row answered as the consent', old: "return { model: v.model, accountPools: v.accountPools, from: 'row' };", new: "return { model: v.model, accountPools: v.accountPools, from: 'consent' };" },
  { id: 'SW-5 a live row answers the consent\'s values', old: 'const v = consentStartValuesOf(row, row);', new: 'const v = { model: \'fable\' as const, accountPools: { pools: [], untagged: false } };' },
  { id: 'SW-6 the consent on is not read', old: "if (read.word === 'on' || (read.word === 'unconfirmed' && read.why === 'held')) {", new: "if (read.word === 'unconfirmed' && read.why === 'held') {" },
  { id: 'SW-7 a held consent is not read', old: "if (read.word === 'on' || (read.word === 'unconfirmed' && read.why === 'held')) {", new: "if (read.word === 'on') {" },
  { id: 'SW-8 the consent off is read', old: "if (read.word === 'on' || (read.word === 'unconfirmed'", new: "if (read.word === 'on' || read.word === 'off' || (read.word === 'unconfirmed'" },
  { id: 'SW-9 the consent never read as held', old: "read.word === 'unconfirmed' && read.why === 'held')) {", new: "read.word === 'unconfirmed')) {" },
  { id: 'SW-10 the consent answered as the row', old: "return { model: v.model, accountPools: v.accountPools, from: 'consent' };", new: "return { model: v.model, accountPools: v.accountPools, from: 'row' };" },
  { id: 'SW-11 a row never made live ignores the consent', old: 'const v = consentStartValuesOf(row, read.values);', new: 'const v = row === null ? read.values : row;' },
  { id: 'SW-12 no proposal answers the proposal', old: 'return proposal === null ? null : {', new: 'return proposal === null ? { model: \'opus\' as const, accountPools: { pools: [], untagged: false }, from: \'proposal\' as const } : {' },
  { id: 'SW-13 a proposal is dropped', old: 'return proposal === null ? null :', new: 'return true ? null :' },
  { id: 'SW-14 the proposal answered as the consent', old: "accountPools: proposal.accountPools, from: 'proposal' }", new: "accountPools: proposal.accountPools, from: 'consent' }" },
]);

export const CONSENT_WIRE_MUTANT_SETS: Record<string, MutantSet<never>> = {
  [CONSENT_START_VALUES_OF_KEY]: CONSENT_START_VALUES_OF_SET as MutantSet<never>,
  [CONSENT_WIRE_OF_KEY]: CONSENT_WIRE_OF_SET as MutantSet<never>,
  [CONSENT_PROPOSAL_OF_KEY]: CONSENT_PROPOSAL_OF_SET as MutantSet<never>,
  [CONSENT_STARTS_WITH_OF_KEY]: CONSENT_STARTS_WITH_OF_SET as MutantSet<never>,
};
