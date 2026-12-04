// The start lane's decider and its shadow pass act on nothing, and its PR 2 writers have one home each (Overlord spec §3.2.1,
// C83 to C87; plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md` Task 10). Three censuses over `server/src`, each
// with a CONTROL that plants a violation and sees it:
//   (a) the lane's PR 2 writers are defined and called only in their homes, counted by call site, never by definition (review
//       4891 A4: a call planted inside the writer's own file counts): the pass record (`recordStartPassInTx`) defined in its
//       store and called once by the `CoordStore` facade, whose method the one pass module calls once; Try again's consumption
//       (`consumeTryAgainInTx`) defined in its store and called nowhere (D-9313: built and tested here, called from PR 3); the
//       flag's clear (`clearTryAgainInTx`) defined in the consent's store and called once, by the lane's store;
//   (b) nothing acts: the decider's module (`overlordAutoStart.ts`) and the pass's (`overlordStartPass.ts`) call no designation
//       writer, no lane arm and no body method but the probe (`poolAnswer`);
//   (c) `createSteps` is called outside its own file only by the decider, so the lane decides through the designate door's own
//       steps and nothing else does.
// The identity port's `consent()` is still called from no file: PR 1's census (`overlord-consent-census.test.ts` (a)) pins it, and
// PR 3 names its one caller there. SQL writing `overlord_autostart` sits only in its store: the same census's (d).
// The census keys on NAMES, as PR 1's does. KNOWN WIDTH: a writer renamed on import, or a body method reached through a computed
// key, is outside it.
import { describe, it, expect } from 'vitest';
import { ALL, rel } from './helpers.js';
import { parseSource, type ParsedFile } from '../scan/parse.js';
import { parsedFile } from '../scan/symbols.js';

const SERVER_SRC = ALL.map(rel).filter((f) => f.startsWith('server/src/'));
const DECIDER = 'server/src/coord/overlordAutoStart.ts';
const PASS = 'server/src/coord/overlordStartPass.ts';
const LANE_STORE = 'server/src/coord/overlordAutoStartStore.ts';
const CONSENT_STORE = 'server/src/coord/overlordConsentStore.ts';
const FACADE = 'server/src/coord/store.ts';
/** `consumeTryAgainInTx` clears the flag in its own transaction: the lane store's one call of the clear. */
const CLEAR_CALLS_IN_LANE_STORE = 1;

/** The call sites of any of `names`, per file that has one. A definition is not a call site (review 4891 A4), so a call planted
 *  inside a writer's own file, beside its definition, is counted. */
const callSites = (files: readonly string[], names: readonly string[], parse: (f: string) => ParsedFile): Record<string, number> =>
  Object.fromEntries(files.flatMap((f) => {
    const n = parse(f).calls.filter((c) => c.name !== null && names.includes(c.name)).length;
    return n > 0 ? [[f, n] as const] : [];
  }));
/** The files that define `name`, as a method or a function. */
const definedIn = (files: readonly string[], name: string, parse: (f: string) => ParsedFile): string[] =>
  files.filter((f) => parse(f).symbols.some((s) => s.name === name)).sort();

// ── (a) the PR 2 writers' homes ───────────────────────────────────────────────────────────────────────────────────────────
describe('(a) the lane\'s PR 2 writers are defined and called only in their homes', () => {
  it('the pass record: defined in its store; called once by the facade (its method) and once by the pass module', () => {
    expect(definedIn(SERVER_SRC, 'recordStartPassInTx', parsedFile)).toEqual([LANE_STORE]);
    expect(callSites(SERVER_SRC, ['recordStartPass', 'recordStartPassInTx'], parsedFile)).toEqual({ [FACADE]: 1, [PASS]: 1 });
  });

  it('Try again\'s consumption: defined in its store and called nowhere, not even there (D-9313, PR 3 calls it)', () => {
    expect(definedIn(SERVER_SRC, 'consumeTryAgainInTx', parsedFile)).toEqual([LANE_STORE]);
    expect(callSites(SERVER_SRC, ['consumeTryAgainInTx'], parsedFile)).toEqual({});
  });

  it('the Try again flag\'s clear: defined in the consent\'s store, called only by the lane\'s store', () => {
    expect(definedIn(SERVER_SRC, 'clearTryAgainInTx', parsedFile)).toEqual([CONSENT_STORE]);
    expect(callSites(SERVER_SRC, ['clearTryAgainInTx'], parsedFile)).toEqual({ [LANE_STORE]: CLEAR_CALLS_IN_LANE_STORE });
  });

  it('CONTROL: a planted call is counted in another file and inside the writer\'s own file; a definition alone is not', () => {
    const src: Record<string, string> = {
      'server/src/coord/routes.ts': 'coord.recordStartPass({ consentSeen, verdict, facts, at });',
      'server/src/coord/overlordRoutes.ts': 'consumeTryAgainInTx(db, at);',
      'server/src/watch.ts': 'clearTryAgainInTx(db);',
      [LANE_STORE]: 'export function consumeTryAgainInTx(db, at) { return at; }\nexport function other(db, at) { return consumeTryAgainInTx(db, at); }',
      [CONSENT_STORE]: 'export function clearTryAgainInTx(db) { return db; }',
    };
    const parse = (f: string): ParsedFile => parseSource(src[f] ?? '', f);
    const files = Object.keys(src);
    expect(callSites(files, ['recordStartPass', 'recordStartPassInTx'], parse)).toEqual({ 'server/src/coord/routes.ts': 1 });
    expect(callSites(files, ['consumeTryAgainInTx'], parse)).toEqual({ 'server/src/coord/overlordRoutes.ts': 1, [LANE_STORE]: 1 });
    expect(callSites(files, ['clearTryAgainInTx'], parse)).toEqual({ 'server/src/watch.ts': 1 });
    expect(definedIn(files, 'consumeTryAgainInTx', parse)).toEqual([LANE_STORE]);
  });
});

// ── (b) nothing acts ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** The designation's writers, the lane arm's, and every body method but the probe (`OverlordBody` in `overlordRoutes.ts`). */
const ACTS = [
  'designatePending', 'rebindPending', 'bindPendingGeneration', 'failPending', 'goLive', 'retire', 'stopDone',
  'setLaneArm', 'armLaneUnderConsent', 'armLaneUnderConsentInTx', 'setConsent', 'requestTryAgain',
  'ensureProject', 'create', 'writeSet', 'writeClass', 'clearProfile', 'keepAwake', 'ensure', 'stop', 'createBody',
];
/** The act names `file` calls (definitions are not counted: the decider defines none of them). */
const actsCalled = (p: ParsedFile): string[] => [...new Set(p.calls.flatMap((c) => (c.name !== null && ACTS.includes(c.name) ? [c.name] : [])))].sort();

describe('(b) the decider and the shadow pass act on nothing', () => {
  it('the decider calls no act', () => {
    expect(actsCalled(parsedFile(DECIDER))).toEqual([]);
  });

  it('the pass calls no act: its one body call is the probe', () => {
    const p = parsedFile(PASS);
    expect(actsCalled(p)).toEqual([]);
    expect(p.calls.some((c) => c.name === 'poolAnswer')).toBe(true);
  });

  it('CONTROL: a planted designation write, a planted lane arm and a planted body call are each seen; the probe is not', () => {
    const planted = 'server/src/coord/overlordStartPass.ts';
    expect(actsCalled(parseSource('d.coord.designatePending(j, i);', planted))).toEqual(['designatePending']);
    expect(actsCalled(parseSource('coord.armLaneUnderConsent({ lane, actor, at });', planted))).toEqual(['armLaneUnderConsent']);
    expect(actsCalled(parseSource('await d.body.keepAwake(id, true); await d.body.create(x);', planted))).toEqual(['create', 'keepAwake']);
    expect(actsCalled(parseSource('await d.body.poolAnswer(id);', planted))).toEqual([]);
  });
});

// ── (c) createSteps' one outside caller ───────────────────────────────────────────────────────────────────────────────────
const STEPS_HOME = 'server/src/coord/overlordDesignation.ts';
const outsideCallers = (files: readonly string[], parse: (f: string) => ParsedFile): string[] =>
  files.filter((f) => f !== STEPS_HOME && parse(f).calls.some((c) => c.name === 'createSteps')).sort();

describe('(c) createSteps has one caller outside its file, the decider', () => {
  it('only overlordAutoStart.ts calls it from outside overlordDesignation.ts', () => {
    expect(outsideCallers(SERVER_SRC, parsedFile)).toEqual([DECIDER]);
  });

  it('CONTROL: a planted second caller is seen', () => {
    const src: Record<string, string> = { [DECIDER]: 'const v = createSteps(f);', 'server/src/coord/overlordRoutes.ts': 'const v = createSteps(f);' };
    expect(outsideCallers(Object.keys(src), (f) => parseSource(src[f] ?? '', f))).toEqual(['server/src/coord/overlordRoutes.ts', DECIDER].sort());
  });
});
