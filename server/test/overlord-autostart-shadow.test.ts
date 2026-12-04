// The start lane's pass (Overlord spec §3.2.1, C83 to C87; plans `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md`
// Task 9 and `…-pr3.md` Task 8; D-9311 the probe's bound): `overlordStartPass.ts#startPassOf` over a real `CoordStore` on a
// migrated fixture coord db, with a body that answers the probe and records every other call (`overlordStartPassRig.ts`). With no
// consent actor (`act: false`, the identity port answering null) the pass records and acts on nothing, as PR 2's shadow did; with
// one (`act: true`) it acts on the second decision through the doors' own writers and steps (PR 3, D-9340, D-9341).
import { describe, it, expect, vi, afterEach, afterAll } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { startPassOf } from '../src/coord/overlordStartPass.js';
import { overlordLanePortOf, type OverlordBody, type OverlordLaneDeps } from '../src/coord/overlordRoutes.js';
import { runOverlordStartPass } from '../src/continuity/renewalActs.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { isConsentActor } from '../src/auth/attributionIdentity.js';
import type { OverlordBodyState } from '../src/coord/overlordDesignation.js';
import { GEN, consentRow } from './overlordConsentRig.js';
import {
  MIN, NEW_ID, OLD_ID, T0, armableContinuity, autoRow, bindOld, closeRigs, desRow, passRig as rig, send,
} from './overlordStartPassRig.js';
import { removeTmpFixtures } from './tmpHelpers.js';

const extra: DatabaseSync[] = [];
afterEach(async () => { for (const c of extra.splice(0)) { try { c.close(); } catch { /* closed */ } } await closeRigs(); });
afterAll(() => removeTmpFixtures());

describe('the start lane\'s pass, recording (PR 2 Task 9)', () => {
  it('with every gate passing and a fresh probe it records start; with no consent actor it acts on nothing', async () => {
    const g = await rig();
    const spies = (['designatePending', 'rebindPending', 'setLaneArm', 'armLaneUnderConsent'] as const).map((m) => vi.spyOn(g.r.coord, m));
    const designationBefore = g.r.coord.designationRead();
    const pass = startPassOf(g.deps);
    const a = await pass();
    expect(a).toMatchObject({ probed: true, recorded: 'changed', verdict: { word: 'start' }, acted: { act: 'none', why: 'no-actor' } });
    expect(autoRow(g.r)).toMatchObject({ lastOutcome: 'start' });
    expect(g.asked).toHaveLength(1);
    for (const s of spies) expect(s).not.toHaveBeenCalled();
    expect(g.calls).toEqual([]);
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

  it('a standing Try again is consumed once, before the pass decides, under the key the pass read (C86, D-9313 wired)', async () => {
    const g = await rig();
    expect((await send(g.r, { tryAgain: true })).json()).toMatchObject({ ok: true, tryAgain: true });
    const flag = consentRow(g.r)!['tryAgainAt'];
    expect(flag).not.toBeNull();
    const pass = startPassOf(g.deps);
    expect(await pass()).toMatchObject({ consumed: true });
    expect(consentRow(g.r)!['tryAgainAt']).toBeNull();
    expect(autoRow(g.r)!['tryAgainConsumedAt']).toBe(flag);
    g.clock.t = T0 + 5000;
    expect(await pass()).toMatchObject({ consumed: false });
    expect(autoRow(g.r)!['tryAgainConsumedAt']).toBe(flag);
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

describe('the start lane\'s pass, acting (PR 3 Task 8)', () => {
  it('start: records the intent first, then writes the pending row under the consent actor and creates the body', async () => {
    const g = await rig({ act: true });
    const order: string[] = [];
    const original = g.r.coord.designatePending.bind(g.r.coord);
    vi.spyOn(g.r.coord, 'designatePending').mockImplementation((...a: Parameters<CoordStore['designatePending']>) => {
      // the intent stands before the act (D-9341): the lane's attempt is recorded as this id when the door's writer runs
      order.push(`designate:${String(autoRow(g.r)?.['attemptId'])}`);
      expect(isConsentActor(a[1].actor)).toBe(true);
      return original(...a);
    });
    const a = await startPassOf(g.deps)();
    expect(a).toMatchObject({ verdict: { word: 'start' }, recorded: 'changed', acted: { act: 'start', ok: true } });
    expect(order).toEqual([`designate:${NEW_ID}`]);
    expect(desRow(g.r)).toMatchObject({ pendingId: NEW_ID, pendingKind: 'designate', pendingActor: 'ccrc server: overlord-start', pendingActorKind: 'server', pendingGeneration: GEN });
    expect(g.calls).toEqual(['ensureProject', 'create', 'writeSet', 'keepAwake-on']);
    expect(g.delivered).toEqual([NEW_ID]);
    expect(g.r.journal.seen.filter((m) => m.kind !== 'authority-consent').length).toBeGreaterThan(0);
  });

  it('sign-in dark acts on nothing', async () => {
    const g = await rig({ act: true, signIn: false });
    const before = desRow(g.r);
    expect(await startPassOf(g.deps)()).toMatchObject({ verdict: { word: 'waiting', gate: 'auth-off' }, acted: { act: 'none', why: 'no-act' } });
    expect(g.calls).toEqual([]);
    expect(g.delivered).toEqual([]);
    expect(desRow(g.r)).toEqual(before);
  });

  it('acts on the second decision, not the first: a stop stored under the pass\'s read acts on nothing (D-9340)', async () => {
    const g = await rig({ act: true });
    const pass = startPassOf(g.deps);
    // the pass reads a clean row, and the stored row holds a stop by the time its writer decides again
    const clean = g.r.coord.autoStartRow();
    g.r.db.prepare("INSERT INTO overlord_autostart (id, stopped, cause, lastOutcome, backoffCount, failedStarts, updatedAt) VALUES (1, 'ceiling', 'failed', 'failed', 3, ?, ?)")
      .run(JSON.stringify([T0 - 3000, T0 - 2000, T0 - 1000]), T0 - 500);
    vi.spyOn(g.r.coord, 'autoStartRow').mockReturnValue(clean);
    const a = await pass();
    expect(a).toMatchObject({ verdict: { word: 'start' }, acted: { act: 'none', why: 'stopped' } });
    expect(g.calls).toEqual([]);
    expect(desRow(g.r)?.['pendingId'] ?? null).toBeNull();
  });

  it('a writer\'s refusal acts on nothing further: a refused designate creates no body', async () => {
    const g = await rig({ act: true });
    g.r.journal.refuse = 'journal-append';
    const a = await startPassOf(g.deps)();
    expect(a).toMatchObject({ verdict: { word: 'start' }, acted: { act: 'start', ok: false } });
    expect(g.calls).toEqual([]);
    expect(g.delivered).toEqual([]);
  });

  it('rebind is never forced: the absent body is replaced with no stop first, under the consent actor', async () => {
    const g = await rig({ act: true, bodyState: () => ({ kind: 'gone', cause: 'absent' }) });
    bindOld(g.r);
    const rebind = vi.spyOn(g.r.coord, 'rebindPending');
    const a = await startPassOf(g.deps)();
    expect(a).toMatchObject({ verdict: { word: 'rebind', previous: OLD_ID }, acted: { act: 'rebind', ok: true } });
    expect(rebind).toHaveBeenCalledTimes(1);
    expect(Object.keys(rebind.mock.calls[0]![0])).not.toContain('force');
    expect(isConsentActor(rebind.mock.calls[0]![0].actor)).toBe(true);
    expect(g.calls).not.toContain('stop');
    expect(g.calls).toEqual(['ensureProject', 'create', 'writeSet', 'keepAwake-on']);
    expect(desRow(g.r)).toMatchObject({ sessionId: OLD_ID, pendingId: NEW_ID, pendingKind: 'rebind', pendingActor: 'ccrc server: overlord-start' });
  });

  it('restart never stops a body: a stopped body is ensured again; an up or unmeasured one is left alone', async () => {
    let state: OverlordBodyState = { kind: 'gone', cause: 'stopped' };
    const g = await rig({ act: true, bodyState: () => state });
    bindOld(g.r);
    expect(await startPassOf(g.deps)()).toMatchObject({ verdict: { word: 'restart', sessionId: OLD_ID }, acted: { act: 'restart', ok: true } });
    expect(g.calls).toEqual(['ensure', 'keepAwake-on']);
    expect(g.delivered).toEqual([OLD_ID]);
    for (const s of [{ kind: 'up' }, { kind: 'unmeasured', why: 'the tick did not read it' }] as const) {
      state = s;
      g.calls.length = 0;
      g.clock.t += 60_000;
      const a = await startPassOf(g.deps)();
      expect(a.acted).toMatchObject({ act: 'none' });
      expect(g.calls).toEqual([]);
    }
  });

  it('arm: a ticked lane in shadow is armed live under the consent, and marked spent for this consent', async () => {
    const g = await rig({ act: true });
    armableContinuity(g.r);
    const arm = vi.spyOn(g.r.coord, 'armLaneUnderConsent');
    const a = await startPassOf(g.deps)();
    expect(a).toMatchObject({ verdict: { word: 'arm', lanes: ['continuity'] }, acted: { act: 'arm', ok: true } });
    for (const c of arm.mock.calls) expect(isConsentActor(c[0].actor)).toBe(true);
    expect(g.r.coord.laneArmSetting('continuity')).toMatchObject({ kind: 'row', choice: 'live' });
    expect(JSON.parse(String(autoRow(g.r)!['lanesSpent']))).toContain('continuity');
    expect(g.calls).toEqual([]);
  });

  it('arm: a lane the writer decides again and does not write reads as refused, not done', async () => {
    const g = await rig({ act: true });
    armableContinuity(g.r);
    vi.spyOn(g.r.coord, 'armLaneUnderConsent').mockReturnValue({ ok: true, verdict: { kind: 'baseline-missing' } });
    const a = await startPassOf(g.deps)();
    expect(a).toMatchObject({ verdict: { word: 'arm' }, acted: { act: 'arm', ok: false, detail: expect.stringContaining('continuity: baseline-missing') } });
  });
});
