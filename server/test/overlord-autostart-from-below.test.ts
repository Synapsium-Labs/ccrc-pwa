// Nothing from below starts the Overlord, and a consent that moves under an act refuses it (Overlord spec §3.2.1, C83 to C87;
// plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr3.md` Task 9). Three parts:
//   1. the doors: a session's call and a box-token call of designate, rebind, restart and auto-start are refused by the account
//      gate before the door's serialiser, so before any writer and any body call (the fake gate answers as the real one does for a
//      caller with no console session: `unauthenticated` armed, `auth-off` dark; the real gate never reads the box token, and the
//      consent census's (c) pins that the door module never does);
//   2. a census: the lane's `startPass` has one caller, the sweep's `runOverlordStartPass`, and the acts the lane uses are called
//      only from their homes, so no route and no mail lane reaches either;
//   3. for each act, the consent turned off, then held, between the verdict and the act refuses it in its own transaction (the
//      intent write for a restart; `designatePending`, `rebindPending` and the arm writer for theirs), with no body created.
// Fixture HOMEs only, through `overlordConsentRig.ts` and `overlordStartPassRig.ts`.
import { describe, it, expect, vi, afterEach, afterAll } from 'vitest';
import { startPassOf } from '../src/coord/overlordStartPass.js';
import type { CoordStore } from '../src/coord/store.js';
import type { OverlordBodyState } from '../src/coord/overlordDesignation.js';
import { ALL, rel } from './single-definition/helpers.js';
import { parseSource, type ParsedFile } from './scan/parse.js';
import { parsedFile } from './scan/symbols.js';
import { OPERATOR, consentRig, consentRow, type ConsentRig, type GateMode } from './overlordConsentRig.js';
import {
  ON, T0, armableContinuity, autoRow, bindOld, closeRigs, desRow, passRig, type PassRig,
} from './overlordStartPassRig.js';
import { removeTmpFixtures } from './tmpHelpers.js';
import { SET_AB } from './sim/designationSets.js';

afterEach(async () => { await closeRigs(); });
const doorRigs: ConsentRig[] = [];
afterEach(async () => { for (const r of doorRigs.splice(0)) await r.close(); });
afterAll(() => removeTmpFixtures());

// ── 1. the doors ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const DOORS = [
  { url: '/api/overlord/designate', payload: { model: 'opus', accountPools: SET_AB } },
  { url: '/api/overlord/rebind', payload: {} },
  { url: '/api/overlord/restart', payload: {} },
  { url: '/api/overlord/auto-start', payload: ON },
] as const;
/** How the real gate answers a caller with no console session: armed, `unauthenticated`; dark, `auth-off`. */
const NO_CONSOLE_SESSION = ['unauthenticated', 'auth-off'] as const;
/** A session's call: its attribution pair in the body, as a session's `ccrc-api` call carries it. A box-token call: the box
 *  token's header. Neither is a console session. */
const CALLERS = {
  session: { headers: {}, body: { fromId: 'project-a-worker', fromUuid: '11111111-2222-3333-4444-555555555555' } },
  'box-token': { headers: { 'x-ccrc-mail-token': 'a'.repeat(64) }, body: {} },
} as const;

describe('1. a session\'s call and a box-token call of the four doors are refused before any writer', () => {
  for (const door of DOORS) {
    for (const [caller, shape] of Object.entries(CALLERS)) {
      for (const word of NO_CONSOLE_SESSION) {
        it(`${door.url}: a ${caller} call, gate ${word}: refused, no serialiser entered, nothing written, no body call`, async () => {
          const r = await consentRig();
          doorRigs.push(r);
          const consentBefore = consentRow(r);
          const designationBefore = desRow(r);
          const autoBefore = autoRow(r);
          const writers = (['designatePending', 'rebindPending', 'setConsent', 'requestTryAgain', 'armLaneUnderConsent', 'retire', 'goLive'] as const)
            .map((m) => vi.spyOn(r.coord, m));
          r.gate.mode = word as GateMode;
          const runs = r.serialRuns.n;
          const res = await r.app.inject({ method: 'POST', url: door.url, headers: shape.headers, payload: { ...door.payload, ...shape.body } });
          expect(res.statusCode).toBeGreaterThanOrEqual(400);
          expect(res.json()).toMatchObject({ error: word });
          expect(r.gate.asks).toHaveLength(1);
          expect(r.serialRuns.n).toBe(runs);
          for (const s of writers) expect(s).not.toHaveBeenCalled();
          expect(r.body).toEqual([]);
          expect(consentRow(r)).toEqual(consentBefore);
          expect(desRow(r)).toEqual(designationBefore);
          expect(autoRow(r)).toEqual(autoBefore);
        });
      }
    }
  }

  it('CONTROL: the same call with the gate passing reaches the door (the auto-start door writes the consent)', async () => {
    const r = await consentRig();
    doorRigs.push(r);
    const res = await r.app.inject({ method: 'POST', url: '/api/overlord/auto-start', headers: CALLERS['box-token'].headers, payload: ON });
    expect(res.statusCode).toBe(200);
    expect(consentRow(r)).toMatchObject({ state: 'on' });
  });
});

// ── 2. the census: one caller of the pass, and the acts' homes ───────────────────────────────────────────────────────────────
const SERVER_SRC = ALL.map(rel).filter((f) => f.startsWith('server/src/'));
const SWEEP = 'server/src/continuity/renewalActs.ts';
/** The stall watch's sampler has a method of the same name (`watch.ts`, D-5832): a call reached through `stall()` is its. */
const lanePassCalls = (p: ParsedFile): number =>
  p.calls.filter((c) => c.name === 'startPass' && !/stall\(\)\??\.startPass$/.test(c.callee)).length;
/** The acts the start lane uses, and their homes: the doors, the steps they share, the pass, the facade and the stores that
 *  define them. A route or a mail lane outside these files cannot reach one. */
const LANE_ACTS = ['designatePending', 'rebindPending', 'createBody', 'restartBody', 'armLaneUnderConsent', 'armLaneUnderConsentInTx'];
const ACT_HOMES = [
  'server/src/coord/overlordRoutes.ts', 'server/src/coord/overlordStartSteps.ts', 'server/src/coord/overlordStartPass.ts',
  'server/src/coord/store.ts', 'server/src/coord/overlordDesignationStore.ts', 'server/src/coord/overlordAutoStartStore.ts',
].sort();
const actCallers = (files: readonly string[], parse: (f: string) => ParsedFile): string[] =>
  files.filter((f) => parse(f).calls.some((c) => c.name !== null && LANE_ACTS.includes(c.name))).sort();

describe('2. no route and no mail lane reaches the pass or its acts', () => {
  it('the lane\'s startPass is called from one file, the sweep\'s runOverlordStartPass', () => {
    const callers = Object.fromEntries(SERVER_SRC.flatMap((f) => { const n = lanePassCalls(parsedFile(f)); return n > 0 ? [[f, n] as const] : []; }));
    expect(callers).toEqual({ [SWEEP]: 1 });
  });

  it('the lane\'s acts are called only from their homes; no mail module is among them', () => {
    const callers = actCallers(SERVER_SRC, parsedFile);
    expect(callers.filter((f) => !ACT_HOMES.includes(f))).toEqual([]);
    expect(callers.filter((f) => /mail/i.test(f))).toEqual([]);
  });

  it('CONTROL: a planted pass call in a route module and a planted act in the mail lane are seen; the stall sampler is not', () => {
    const src: Record<string, string> = {
      'server/src/coord/routes.ts': 'await deps.lane.startPass();',
      'server/src/coord/mailRoutes.ts': 'coord.designatePending(j, i);',
      'server/src/watch.ts': 'this.stall().startPass();',
    };
    const parse = (f: string): ParsedFile => parseSource(src[f] ?? '', f);
    expect(Object.keys(src).filter((f) => lanePassCalls(parse(f)) > 0)).toEqual(['server/src/coord/routes.ts']);
    expect(actCallers(Object.keys(src), parse)).toEqual(['server/src/coord/mailRoutes.ts']);
  });
});

// ── 3. the consent moving under the act ─────────────────────────────────────────────────────────────────────────────────────
type Move = 'off' | 'held';
/** The consent moved: switched off by the operator through its writer, or held (the restore guard's mark on the record). */
function moveConsent(r: ConsentRig, how: Move): void {
  const read = r.coord.consentRead();
  if (read.word !== 'on') throw new Error(`the consent reads ${read.word}, not on`);
  if (how === 'off') {
    expect(r.coord.setConsent(r.journal, { write: { act: 'write', state: 'off', values: { ...read.values, opKey: 'op-moved-off' } }, actor: OPERATOR, at: T0 })).toMatchObject({ ok: true });
  } else {
    r.db.prepare('INSERT INTO overlord_autostart (id, heldOpKey, updatedAt) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET heldOpKey = excluded.heldOpKey')
      .run(read.values.opKey, T0);
  }
  expect(r.coord.consentRead().word).toBe(how === 'off' ? 'off' : 'unconfirmed');
}

/** The identity port's consent actor minted as the pass asks for it, then the consent moved before the writer runs. */
function moveAfterMint(g: PassRig, how: Move): void {
  const mint = g.identity.consent.bind(g.identity);
  g.deps = { ...g.deps, identity: { consent: () => { const a = mint(); expect(a).not.toBeNull(); moveConsent(g.r, how); return a; } } };
}

const MOVES: readonly Move[] = ['off', 'held'];

describe('3. the consent turned off or held between the verdict and the act refuses the act in its own transaction', () => {
  for (const how of MOVES) {
    it(`start, consent ${how}: designatePending refuses the actor; no pending row, no body`, async () => {
      const g = await passRig({ act: true });
      moveAfterMint(g, how);
      const a = await startPassOf(g.deps)();
      expect(a).toMatchObject({ verdict: { word: 'start' }, acted: { act: 'start', ok: false, detail: 'actor' } });
      expect(desRow(g.r)?.['pendingId'] ?? null).toBeNull();
      expect(g.calls).toEqual([]);
      expect(g.delivered).toEqual([]);
    });

    it(`rebind, consent ${how}: rebindPending refuses the actor; the binding stands, no body`, async () => {
      const g = await passRig({ act: true, bodyState: () => ({ kind: 'gone', cause: 'absent' }) });
      bindOld(g.r);
      const before = desRow(g.r);
      moveAfterMint(g, how);
      const a = await startPassOf(g.deps)();
      expect(a).toMatchObject({ verdict: { word: 'rebind' }, acted: { act: 'rebind', ok: false, detail: 'actor' } });
      expect(desRow(g.r)).toMatchObject({ sessionId: before?.['sessionId'], pendingId: null });
      expect(g.calls).toEqual([]);
    });

    it(`arm, consent ${how}: the arm writer refuses the actor; the lane stays in shadow`, async () => {
      const g = await passRig({ act: true });
      armableContinuity(g.r);
      moveAfterMint(g, how);
      const a = await startPassOf(g.deps)();
      expect(a).toMatchObject({ verdict: { word: 'arm', lanes: ['continuity'] }, acted: { act: 'arm', ok: false } });
      expect(g.r.coord.laneArmSetting('continuity')).toMatchObject({ kind: 'row', choice: 'shadow' });
      expect(g.calls).toEqual([]);
    });

    it(`restart, consent ${how}: the intent write refuses the moved consent; the body is not ensured`, async () => {
      const state: OverlordBodyState = { kind: 'gone', cause: 'stopped' };
      const g = await passRig({ act: true, bodyState: () => state });
      bindOld(g.r);
      const original = g.r.coord.recordActIntent.bind(g.r.coord);
      vi.spyOn(g.r.coord as CoordStore, 'recordActIntent').mockImplementation((i) => { moveConsent(g.r, how); return original(i); });
      const a = await startPassOf(g.deps)();
      expect(a).toMatchObject({ verdict: { word: 'restart' }, recorded: 'refused', acted: { act: 'none', why: 'not-recorded' } });
      expect(g.calls).toEqual([]);
      expect(g.delivered).toEqual([]);
    });
  }

  it('CONTROL: with the consent left on, each act goes through (start creates its body)', async () => {
    const g = await passRig({ act: true });
    expect(await startPassOf(g.deps)()).toMatchObject({ acted: { act: 'start', ok: true } });
    expect(g.calls).toContain('create');
  });
});
