// The start lane's decider and its shadow pass act on nothing, and its PR 2 writers have one home each (Overlord spec §3.2.1,
// C83 to C87; plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md` Task 10). Three censuses over `server/src`, each
// with a CONTROL that plants a violation and sees it:
//   (a) the lane's PR 2 writers are named only in their homes: the pass record (`recordStartPass…`) in its store, the `CoordStore`
//       facade and the one pass module; Try again's consumption (`consumeTryAgainInTx`) in its store alone (D-9313: built and
//       tested here, called from PR 3); the flag's clear (`clearTryAgainInTx`) in the consent's store, which defines it, and the
//       lane's store, its one caller;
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

/** Files that call (or define, as a method or a function) any of `names`. */
const callers = (files: readonly string[], names: readonly string[], parse: (f: string) => ParsedFile): string[] =>
  files.filter((f) => {
    const p = parse(f);
    return p.calls.some((c) => c.name !== null && names.includes(c.name)) || p.symbols.some((s) => names.includes(s.name));
  }).sort();

// ── (a) the PR 2 writers' homes ───────────────────────────────────────────────────────────────────────────────────────────
describe('(a) the lane\'s PR 2 writers are named only in their homes', () => {
  it('the pass record: its store, the facade and the pass module', () => {
    expect(callers(SERVER_SRC, ['recordStartPass', 'recordStartPassInTx'], parsedFile)).toEqual([FACADE, LANE_STORE, PASS].sort());
  });

  it('Try again\'s consumption: its store alone (D-9313, PR 3 calls it)', () => {
    expect(callers(SERVER_SRC, ['consumeTryAgainInTx'], parsedFile)).toEqual([LANE_STORE]);
  });

  it('the Try again flag\'s clear: the consent\'s store, which defines it, and the lane\'s store, its one caller', () => {
    expect(callers(SERVER_SRC, ['clearTryAgainInTx'], parsedFile)).toEqual([LANE_STORE, CONSENT_STORE].sort());
  });

  it('CONTROL: a planted caller of each is counted', () => {
    const src: Record<string, string> = {
      'server/src/coord/routes.ts': 'coord.recordStartPass({ consentSeen, verdict, facts, at });',
      'server/src/coord/overlordRoutes.ts': 'consumeTryAgainInTx(db, at);',
      'server/src/watch.ts': 'clearTryAgainInTx(db);',
    };
    const parse = (f: string): ParsedFile => parseSource(src[f] ?? '', f);
    expect(callers(Object.keys(src), ['recordStartPass', 'recordStartPassInTx'], parse)).toEqual(['server/src/coord/routes.ts']);
    expect(callers(Object.keys(src), ['consumeTryAgainInTx'], parse)).toEqual(['server/src/coord/overlordRoutes.ts']);
    expect(callers(Object.keys(src), ['clearTryAgainInTx'], parse)).toEqual(['server/src/watch.ts']);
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
