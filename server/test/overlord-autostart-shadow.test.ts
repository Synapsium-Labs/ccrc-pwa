// The start lane's shadow pass (Overlord spec §3.2.1, C83 to C87; plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md`
// Task 9; D-9311 the probe's bound, D-9313 Try again's consumption is PR 3's): `overlordStartPass.ts#startPassOf` over a real
// `CoordStore` on a migrated fixture coord db (`overlordConsentRig.ts`), with a fake body whose every method but `poolAnswer`
// throws. The pass records what the lane WOULD do and acts on nothing: no designation writer, no lane arm, no other body call.
import { describe, it, expect, vi, afterEach, afterAll } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { startPassOf,type StartPassDeps } from '../src/coord/overlordStartPass.js';
import { overlordLanePortOf, type OverlordBody, type OverlordLaneDeps } from '../src/coord/overlordRoutes.js';
import { runOverlordStartPass } from '../src/continuity/renewalActs.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { AUTOSTART_PROBE_EVERY_MS } from '../../shared/overlord-autostart.js';
import { DESIGNATE_CCD_WORDS } from '../../shared/overlord-designation.js';
import type { PoolAnswerRead } from '../src/poolrule.js';
import { consentRig, consentRow, type ConsentRig } from './overlordConsentRig.js';
import { removeTmpFixtures } from './tmpHelpers.js';
import { ROSTER, SET_AB, limit } from './sim/designationSets.js';

const NOW_S = 2_000_000;
const T0 = NOW_S * 1000;
const MIN = AUTOSTART_PROBE_EVERY_MS;
const ANSWER: PoolAnswerRead = {
  kind: 'answer', answer: { side: 'set:pool-a', verdict: 'serve', poolSide: 'account', poolState: 'untagged', crossing: 'none', account: 'lane-a' },
};
const ON = { state: 'on', model: 'opus', accountPools: SET_AB, lanes: ['anchor-slot', 'continuity'] };

const rigs: ConsentRig[] = [];
const extra: DatabaseSync[] = [];
afterEach(async () => { for (const c of extra.splice(0)) { try { c.close(); } catch { /* closed */ } } for (const r of rigs.splice(0)) await r.close(); });
afterAll(() => removeTmpFixtures());

const send = (r: ConsentRig, payload: unknown) => r.app.inject({ method: 'POST', url: '/api/overlord/auto-start', payload: payload as object });

interface Rig {
  r: ConsentRig; clock: { t: number }; asked: string[]; body: Pick<OverlordBody, 'poolAnswer'>; deps: StartPassDeps;
  serial: StartPassDeps['serial']; hold(): { release(): void };
}

/** A real store with the consent on, every gate passing at the fixture clock, and a body that answers the probe and throws on all else. */
async function rig(over: { signIn?: boolean; consentOn?: boolean; coord?: CoordStore } = {}): Promise<Rig> {
  const r = await consentRig();
  rigs.push(r);
  if (over.consentOn !== false) expect((await send(r, ON)).statusCode).toBe(200);
  const clock = { t: T0 };
  const asked: string[] = [];
  const body = new Proxy({ poolAnswer: async (id: string) => { asked.push(id); return ANSWER; } } as unknown as OverlordBody, {
    get: (t, k) => { if (k in t) return (t as never)[k]; throw new Error(`the pass called body.${String(k)}`); },
  });
  let tail: Promise<unknown> = Promise.resolve();
  const serial: StartPassDeps['serial'] = (fn) => { const run = tail.then(fn, fn); tail = run.catch(() => undefined); return run; };
  const shares = { kind: 'reading', finishedAtS: NOW_S, byAccount: { 'lane-a': 5, 'lane-b': 5, 'lane-c': 5 } } as const;
  const facts: StartPassDeps['facts'] = {
    ccdWords: () => [...DESIGNATE_CCD_WORDS], serverWords: ['continuity-v1'], builds: () => 'agreed',
    roster: () => ({ ...ROSTER, accounts: ROSTER.accounts.map((a) => ({ ...a, fableBilling: 'included' as const })) }),
    limits: async () => Object.fromEntries(['lane-a', 'lane-b', 'lane-c'].map((id) => [id, limit()])),
    shares: async () => shares, authority: () => ({ kind: 'coherent' }),
  };
  const deps: StartPassDeps = {
    serial, clock: { wall: () => clock.t } as StartPassDeps['clock'], coord: over.coord ?? r.coord, body, facts,
    signIn: () => ({ enabled: over.signIn !== false, origin: 'https://example.test' }),
    entropy: { uuid: () => '12345678-aaaa-bbbb-cccc-dddddddddddd' },
  };
  return {
    r, clock, asked, body, deps, serial,
    hold: () => {
      let release!: () => void;
      const gate = new Promise<void>((res) => { release = res; });
      void serial(() => gate);
      return { release };
    },
  };
}

const autoRow = (r: ConsentRig): Record<string, unknown> | undefined =>
  r.db.prepare('SELECT * FROM overlord_autostart WHERE id = 1').get() as Record<string, unknown> | undefined;

describe('the start lane\'s shadow pass (Task 9)', () => {
  it('with every gate passing and a fresh probe it records start and acts on nothing', async () => {
    const g = await rig();
    const spies = (['designatePending', 'rebindPending', 'setLaneArm', 'armLaneUnderConsent'] as const).map((m) => vi.spyOn(g.r.coord, m));
    const designationBefore = g.r.coord.designationRead();
    const pass = startPassOf(g.deps);
    const a = await pass();
    expect(a).toMatchObject({ probed: true, recorded: 'changed', verdict: { word: 'start' } });
    expect(autoRow(g.r)).toMatchObject({ lastOutcome: 'start' });
    expect(g.asked).toHaveLength(1);
    for (const s of spies) expect(s).not.toHaveBeenCalled();
    expect(g.r.coord.designationRead()).toEqual(designationBefore);
    expect(g.r.journal.seen.filter((m) => m.kind !== 'authority-consent')).toEqual([]);
  });

  it('asks the probe at most once a minute across passes, across a restart, and only when every other gate passes', async () => {
    const g = await rig();
    const pass = startPassOf(g.deps);
    await pass();
    g.clock.t = T0 + MIN / 2;
    expect(await pass()).toMatchObject({ probed: false, verdict: { word: 'start' } });
    expect(g.asked).toHaveLength(1);
    // a minute after the first answer, the answer is stale and the verdict is probe-due again: asked again
    g.clock.t = T0 + MIN;
    expect(await pass()).toMatchObject({ probed: true });
    expect(g.asked).toHaveLength(2);

    // a restart inside the minute: a new pass over a reopened store has no in-memory answer, and the row's probeAskedAt is the bound
    // The file through SQLite's own pragma, not `DatabaseSync.location()`, which the node floor (22.16) does not have.
    const file = (g.r.db.prepare('PRAGMA database_list').all() as { name: string; file: string }[]).find((x) => x.name === 'main')?.file;
    expect(file).toBeTruthy();
    const reopenedDb = openCoordDb(file as string);
    extra.push(reopenedDb);
    const reopened = new CoordStore(reopenedDb);
    expect(reopened.autoStartRow()).toMatchObject({ kind: 'row', probeAskedAt: T0 + MIN });
    g.clock.t = T0 + MIN + MIN / 2;
    const again = startPassOf({ ...g.deps, coord: reopened });
    expect(await again()).toMatchObject({ probed: false, verdict: { word: 'probe-due' } });
    expect(g.asked).toHaveLength(2);
    // past the minute it asks
    g.clock.t = T0 + 2 * MIN;
    expect(await again()).toMatchObject({ probed: true, verdict: { word: 'start' } });
    expect(g.asked).toHaveLength(3);
  });

  it('never asks the probe with sign-in off or the consent off', async () => {
    const dark = await rig({ signIn: false });
    expect(await startPassOf(dark.deps)()).toMatchObject({ probed: false, verdict: { word: 'waiting' } });
    expect(dark.asked).toEqual([]);
    const off = await rig({ consentOn: false });
    expect((await send(off.r, { state: 'off' })).statusCode).toBe(200);
    expect(await startPassOf(off.deps)()).toMatchObject({ probed: false, verdict: { word: 'consent-off' } });
    expect(off.asked).toEqual([]);
  });

  it('a waiting gate records its word, and an unchanged second pass writes nothing', async () => {
    const g = await rig({ signIn: false });
    const pass = startPassOf(g.deps);
    expect(await pass()).toMatchObject({ recorded: 'changed' });
    expect(autoRow(g.r)).toMatchObject({ lastOutcome: 'waiting', gate: 'auth-off' });
    const before = autoRow(g.r)!['updatedAt'];
    g.clock.t = T0 + 5000;
    expect(await pass()).toMatchObject({ recorded: 'unchanged' });
    expect(autoRow(g.r)!['updatedAt']).toBe(before);
  });

  it('runs on the coordination serialiser: a door holding it delays the pass', async () => {
    const g = await rig();
    const door = g.hold();
    const p = startPassOf(g.deps)();
    await new Promise((res) => setTimeout(res, 50));
    expect(autoRow(g.r)).toBeUndefined();
    expect(g.asked).toEqual([]);
    door.release();
    await p;
    expect(autoRow(g.r)).toMatchObject({ lastOutcome: 'start' });
  });

  it('a pass that throws logs one line naming the start lane and the sweep goes on; no startPass does nothing', async () => {
    const lines: string[] = [];
    await expect(runOverlordStartPass({ startPass: async () => { throw new Error('boom'); } }, (l) => lines.push(l))).resolves.toBeUndefined();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/overlord start lane/);
    expect(lines[0]).toContain('boom');
    const quiet: string[] = [];
    await runOverlordStartPass({}, (l) => quiet.push(l));
    expect(quiet).toEqual([]);
  });

  it('a written record logs one line naming the start lane and its word; an unchanged pass logs nothing; a wait on a new gate logs again (review 4891 A3, 4897 A5)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const g = await rig({ signIn: false });
      let signIn = { enabled: false, origin: 'https://example.test' };
      const pass = startPassOf({ ...g.deps, signIn: () => signIn });
      await pass();
      const written = (): string[] => warn.mock.calls.map((c) => String(c[0]));
      expect(written()).toHaveLength(1);
      expect(written()[0]).toMatch(/overlord start lane/);
      expect(written()[0]).toContain('waiting');
      expect(written()[0]).toContain('auth-off');
      g.clock.t = T0 + 5000;
      await pass();
      expect(warn).toHaveBeenCalledTimes(1);
      // the same word, waiting on another gate: sign-in armed on an insecure origin
      signIn = { enabled: true, origin: 'http://example.test' };
      g.clock.t = T0 + 10_000;
      expect(await pass()).toMatchObject({ recorded: 'changed', verdict: { word: 'waiting', gate: 'insecure-origin' } });
      expect(written()).toHaveLength(2);
      expect(written()[1]).toContain('waiting (insecure-origin)');
    } finally { warn.mockRestore(); }
  });

  it('a new word logs; a write of the probe\'s time alone, once a minute while the lane would start, does not', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const g = await rig();
      const pass = startPassOf(g.deps);
      expect(await pass()).toMatchObject({ probed: true, recorded: 'changed', verdict: { word: 'start' } });
      expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([expect.stringContaining('recorded start')]);
      g.clock.t = T0 + MIN + 1;
      expect(await pass()).toMatchObject({ probed: true, recorded: 'changed', verdict: { word: 'start' } });
      expect(warn).toHaveBeenCalledTimes(1);
    } finally { warn.mockRestore(); }
  });

  it('a pass that stores `ceiling` over a stored `third` prints `recorded failed (ceiling)`, the writer\'s line (review 4903 A2)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const g = await rig();
      const pass = startPassOf(g.deps);
      await pass();
      // a `third` stored on another digest, and three failed starts inside the window: this pass's digest lifts the third, and the
      // window's ceiling, which the verdict reads, is stored in its place
      g.r.db.prepare("UPDATE overlord_autostart SET stopped = 'third', digest = 'another', backoffCount = 3, failedStarts = ?, lastOutcome = 'failed', cause = 'failed' WHERE id = 1")
        .run(JSON.stringify([T0 - 3000, T0 - 2000, T0 - 1000]));
      warn.mockClear();
      g.clock.t = T0 + 1000;
      expect(await pass()).toMatchObject({ recorded: 'changed', verdict: { word: 'failed', stop: 'ceiling' } });
      expect(autoRow(g.r)).toMatchObject({ stopped: 'ceiling', lastOutcome: 'failed' });
      expect(warn.mock.calls.map((c) => String(c[0]))).toEqual(['ccrc-server: overlord start lane: recorded failed (ceiling)']);
    } finally { warn.mockRestore(); }
  });

  it('an unreadable row warns once per spell: once while it stays damaged, and again after a readable pass (review 4891 A3)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const g = await rig({ signIn: false });
      const pass = startPassOf(g.deps);
      await pass();
      const unreadable = (): number => warn.mock.calls.filter((c) => /not recorded \(unreadable\)/.test(String(c[0]))).length;
      g.r.db.exec('UPDATE overlord_autostart SET backoffCount = -1 WHERE id = 1');
      for (let i = 1; i <= 3; i += 1) {
        g.clock.t = T0 + i * 30_000;
        expect(await pass()).toMatchObject({ recorded: 'refused' });
      }
      expect(unreadable()).toBe(1);
      g.r.db.exec('UPDATE overlord_autostart SET backoffCount = 0 WHERE id = 1');
      g.clock.t = T0 + 4 * 30_000;
      expect((await pass()).recorded).not.toBe('refused');
      g.r.db.exec('UPDATE overlord_autostart SET backoffCount = -1 WHERE id = 1');
      g.clock.t = T0 + 5 * 30_000;
      await pass();
      expect(unreadable()).toBe(2);
    } finally { warn.mockRestore(); }
  });

  it('an unconsumed Try again stays unconsumed: consumption is PR 3\'s (D-9313)', async () => {
    const g = await rig();
    expect((await send(g.r, { tryAgain: true })).json()).toMatchObject({ ok: true, tryAgain: true });
    expect(consentRow(g.r)!['tryAgainAt']).not.toBeNull();
    await startPassOf(g.deps)();
    expect(consentRow(g.r)!['tryAgainAt']).not.toBeNull();
    expect(autoRow(g.r)!['tryAgainConsumedAt']).toBeNull();
  });

  it('overlordLanePortOf gives the port a startPass when `start` is wired, and none otherwise', async () => {
    const g = await rig();
    const lane = (start: OverlordLaneDeps['start']): OverlordLaneDeps => ({
      serial: g.serial, body: g.body as OverlordBody, clock: g.deps.clock, coord: g.r.coord, facts: g.deps.facts,
      ...(start === undefined ? {} : { start }),
    } as unknown as OverlordLaneDeps);
    expect(overlordLanePortOf(lane(undefined)).startPass).toBeUndefined();
    const { serial: _s, clock: _c, ...start } = g.deps;
    const port = overlordLanePortOf(lane(start));
    expect(typeof port.startPass).toBe('function');
    await port.startPass!();
    expect(autoRow(g.r)).toMatchObject({ lastOutcome: 'start' });
  });
});
