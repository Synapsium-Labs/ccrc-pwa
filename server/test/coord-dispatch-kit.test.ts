// Kit W2, Task 4 (plan 2026-11-30-kit-w2-one-lane.md; D-9193): the review dispatch mints the route field `kit`. The harness
// follows `dispatch-route.test.ts` (direct `dispatchRun`, one recording runner). Absent port, `none`, a fleet without
// `kit-route-v1` and a refused kit all send the argv a dispatch with no kit port sends, byte for byte.
import { describe, it, expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { dispatchRun, type DispatchRunDeps } from '../src/coord/dispatch.js';
import { clearSender } from '../src/inject/send.js';
import type { Runner } from '../src/exec.js';
import { ACTOR_FLAGS_CAP, KIT_LIVE_CAP, KIT_ROLES_CAP, KIT_ROUTE_CAP, ROUTE_ARGV_CAP, ROUTE_CAP, ROUTE_DEFAULT_CAP } from '../src/ccdargv.js';
import { configDirFor } from '../src/config.js';
import { kitRouteForDispatch } from '../src/kit/kitDispatch.js';
import { encodeKitRoute, parseKitRoute, type KitMintCaps, type KitRouteDecision } from '../src/kit/kitRoute.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import type { KitEntry } from '../../shared/kit.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const PROJECT = 'demo';
const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const VALUE = encodeKitRoute({ mode: 'shadow', role: 'reviewer', digest: kitDigestOf([CCRC]), entries: [CCRC] })!;

const seed = (home: string, id: string): void => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields: Record<string, string> = { wrapper: 'claude', project: PROJECT, workdir: `/w/${id}`, uuid: `u-${id}`, started: '1',
    workspace: id, branch: `ws/${id}`, base: 'origin/main' };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
};

const BASE_VERBS = ['ws-add', 'ensure', 'ws-hold', ACTOR_FLAGS_CAP, ROUTE_ARGV_CAP, ROUTE_DEFAULT_CAP, ROUTE_CAP];

/** `real` wires the production port (`kitRouteForDispatch` over the run's own store); `live` sets the row of the run's role
 *  (`kit-launch` for a review run, `kit-launch-worker` for a work run) live first, else it is set to shadow explicitly. */
const run = async (opts: { kit?: (() => KitRouteDecision) | null; verbs?: string[]; kind?: 'work' | 'review'; real?: { live: boolean } }) => {
  const home = mkTmp('ccrc-dispatch-kit-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  if (opts.real !== undefined) coord.setLaneArm((opts.kind ?? 'review') === 'review' ? 'kit-launch' : 'kit-launch-worker', opts.real.live ? 'live' : 'shadow', 1);
  const opened = coord.openRun({ program: 'p', title: 't', project: PROJECT, wave: 1, waveOf: 2, claimedBy: 'c', kind: opts.kind ?? 'review' });
  if (!('id' in opened)) throw new Error(`fixture openRun refused: ${JSON.stringify(opened)}`);
  const calls: string[][] = [];
  const runner: Runner = async (_cmd, args) => {
    calls.push(args);
    if ((args[0] ?? '') === 'ws-add') seed(home, `${PROJECT}-fresh`);
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const base = testDeps(home, runner);
  const deps: DispatchRunDeps = {
    ...base, coord,
    fleetState: { connected: true, downSince: null, ccdVerbs: opts.verbs ?? [...BASE_VERBS, KIT_ROUTE_CAP], rosterFp: null, build: null },
    configDir: (w: string) => configDirFor(base.cfg, w), turnVerdict: async () => 'idle' as const, sendClear: clearSender(base),
    ...(opts.real !== undefined ? { kitRoute: (r: { kind: string; project: string }, caps: KitMintCaps) => kitRouteForDispatch(coord, r, caps) }
      : opts.kit == null ? {} : { kitRoute: opts.kit }),
  };
  const out = await dispatchRun(deps, opened.id, 'go', undefined);
  expect(out).toMatchObject({ ok: true });
  const wsAdd = calls.find((c) => c[0] === 'ws-add')!.map((t) => (t === `run:${opened.id} dispatch` ? 'run:<id> dispatch' : t));
  const events = coord.runEvents(opened.id).map((e) => e.detail).filter((d): d is string => d !== null);
  return { wsAdd, events };
};

describe('spawnFresh and the kit port (Kit W2 Task 4)', () => {
  it('a route decision, with kit-route-v1 and route-argv-v1: the argv carries --route kit=<value>', async () => {
    const r = await run({ kit: () => ({ kind: 'route', value: VALUE }) });
    const i = r.wsAdd.indexOf(`kit=${VALUE}`);
    expect(i).toBeGreaterThan(0);
    expect(r.wsAdd[i - 1]).toBe('--route');
    expect(r.events).not.toContain('kit-omitted:no-kit-route-cap');
  });

  it('a route decision, the fleet lacking kit-route-v1: the argv is byte-equal to no port, and the omission is journalled', async () => {
    const baseline = await run({});
    const r = await run({ kit: () => ({ kind: 'route', value: VALUE }), verbs: BASE_VERBS });
    expect(r.wsAdd).toEqual(baseline.wsAdd);
    expect(r.events).toContain('kit-omitted:no-kit-route-cap');
    expect(baseline.events).not.toContain('kit-omitted:no-kit-route-cap');
  });

  it('a route decision, the fleet lacking route-argv-v1: no kit is sent either, and the omission is journalled', async () => {
    const verbs = [...BASE_VERBS.filter((v) => v !== ROUTE_ARGV_CAP), KIT_ROUTE_CAP];
    const baseline = await run({ verbs });
    const r = await run({ kit: () => ({ kind: 'route', value: VALUE }), verbs });
    expect(r.wsAdd).toEqual(baseline.wsAdd);
    expect(r.wsAdd.join(' ')).not.toContain('kit=');
    expect(r.events).toContain('kit-omitted:no-kit-route-cap');
  });

  it('none: the argv is byte-equal to no port, and nothing is journalled', async () => {
    const baseline = await run({});
    const r = await run({ kit: () => ({ kind: 'none' }) });
    expect(r.wsAdd).toEqual(baseline.wsAdd);
    expect(r.events.filter((e) => e.startsWith('kit-omitted'))).toEqual([]);
  });

  it('refused store-unreadable: the argv is byte-equal to no port, and kit-omitted:store-unreadable is journalled', async () => {
    const baseline = await run({});
    const r = await run({ kit: () => ({ kind: 'refused', refusal: 'store-unreadable' }) });
    expect(r.wsAdd).toEqual(baseline.wsAdd);
    expect(r.events).toContain('kit-omitted:store-unreadable');
  });
});

describe('the dispatch reads kit-live-v1 for the mint (Kit W2 PR B, Task 5)', () => {
  const kitValueOf = (wsAdd: string[]): string => wsAdd[wsAdd.findIndex((t) => t.startsWith('kit=')) ]!.slice('kit='.length);
  const WITH_LIVE = [...BASE_VERBS, KIT_ROUTE_CAP, KIT_LIVE_CAP];

  it('the row live, the fleet holding kit-route-v1, route-argv-v1 and kit-live-v1: the minted kit begins v1:live:', async () => {
    const r = await run({ real: { live: true }, verbs: WITH_LIVE });
    expect(kitValueOf(r.wsAdd)).toMatch(/^v1:live:/);
  });

  it('the row live, the fleet lacking kit-live-v1: the minted kit begins v1:shadow:', async () => {
    const r = await run({ real: { live: true }, verbs: [...BASE_VERBS, KIT_ROUTE_CAP] });
    expect(kitValueOf(r.wsAdd)).toMatch(/^v1:shadow:/);
  });

  it('the row in shadow, the fleet holding kit-live-v1: the minted kit begins v1:shadow:', async () => {
    const r = await run({ real: { live: false }, verbs: WITH_LIVE });
    expect(kitValueOf(r.wsAdd)).toMatch(/^v1:shadow:/);
  });
});

describe('a worker dispatch mints its own row\'s kit (Kit W3)', () => {
  const kitValueOf = (wsAdd: string[]): string => wsAdd[wsAdd.findIndex((t) => t.startsWith('kit='))]!.slice('kit='.length);
  const ALL = [...BASE_VERBS, KIT_ROUTE_CAP, KIT_LIVE_CAP, KIT_ROLES_CAP];

  it('kit-launch-worker live, kit-live-v1, kit-roles-v1, kit-route-v1 and route-argv-v1: the kit begins v1:live:worker:', async () => {
    const r = await run({ kind: 'work', real: { live: true }, verbs: ALL });
    expect(kitValueOf(r.wsAdd)).toMatch(/^v1:live:worker:/);
  });

  it('kit-launch-worker in shadow: the kit begins v1:shadow:worker:', async () => {
    const r = await run({ kind: 'work', real: { live: false }, verbs: ALL });
    expect(kitValueOf(r.wsAdd)).toMatch(/^v1:shadow:worker:/);
  });

  it('without kit-roles-v1: no kit is sent, the argv equals a dispatch with no port, and no kit-omitted event is recorded', async () => {
    const verbs = ALL.filter((v) => v !== KIT_ROLES_CAP);
    const baseline = await run({ kind: 'work', verbs });
    const r = await run({ kind: 'work', real: { live: true }, verbs });
    expect(r.wsAdd).toEqual(baseline.wsAdd);
    expect(r.wsAdd.join(' ')).not.toContain('kit=');
    expect(r.events.filter((e) => e.startsWith('kit-omitted'))).toEqual([]);
  });

  it('a reviewer dispatch without kit-roles-v1 still mints (Review Focus 1: wave 5\'s lane never waits for the new cap)', async () => {
    const r = await run({ kind: 'review', real: { live: true }, verbs: [...BASE_VERBS, KIT_ROUTE_CAP, KIT_LIVE_CAP] });
    expect(kitValueOf(r.wsAdd)).toMatch(/^v1:live:reviewer:/);
  });
});

describe('kitRouteForDispatch', () => {
  const fresh = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-kit-dispatch-'), '.ccrc', 'coord.db')));
  const REVIEW = { kind: 'review', project: PROJECT };

  const CAPS = { liveArm: true, rolesArm: false };

  it('a work run mints nothing while the box lacks kit-roles-v1, even with its row stored', () => {
    const c = fresh();
    c.setLaneArm('kit-launch-worker', 'shadow', 1);
    expect(kitRouteForDispatch(c, { kind: 'work', project: PROJECT }, CAPS)).toEqual({ kind: 'none' });
  });

  it('a work run, kit-roles-v1 standing and its row in shadow: a shadow worker route', () => {
    const c = fresh();
    c.setLaneArm('kit-launch-worker', 'shadow', 1);
    const d = kitRouteForDispatch(c, { kind: 'work', project: PROJECT }, { liveArm: true, rolesArm: true });
    expect(d.kind).toBe('route');
    if (d.kind !== 'route') return;
    expect(parseKitRoute(d.value)).toMatchObject({ mode: 'shadow', role: 'worker' });
  });

  it('a review run, with the seeded shadow row: a shadow reviewer route holding ccrc=builtin only', () => {
    const d = kitRouteForDispatch(fresh(), REVIEW, CAPS);
    expect(d.kind).toBe('route');
    if (d.kind !== 'route') return;
    const v = parseKitRoute(d.value)!;
    expect(v.mode).toBe('shadow');
    expect(v.role).toBe('reviewer');
    expect(v.entries.map((e) => `${e.name}=${e.version}`)).toEqual(['ccrc=builtin']);
  });

  it('a review run, with the kit-launch row deleted: nothing', () => {
    const c = fresh();
    c.db.exec(`DELETE FROM lane_arm_settings WHERE lane = 'kit-launch'`);
    expect(kitRouteForDispatch(c, REVIEW, CAPS)).toEqual({ kind: 'none' });
  });

  it('a review run, the kit store unreadable: refused store-unreadable', () => {
    const c = fresh();
    c.db.exec('DROP TABLE kit_packages');
    expect(kitRouteForDispatch(c, REVIEW, CAPS)).toEqual({ kind: 'refused', refusal: 'store-unreadable' });
  });
});
