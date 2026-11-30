// Routing spec 2026-09-14 §5.3 (slice 4, Task 3): dispatch is the server's
// ONE place that writes a wave's routing onto the record — the argv itself on
// a fresh wave-1 spawn (no session exists yet to call a verb on), and the
// `ccd route` verb on a resumed wave N>=2 (D-1: no ccd verb can spawn fresh
// into an existing workspace, so a routing change reaches a resumed worker
// only by calling the verb on its session). The harness follows
// `dispatch-skillstate.test.ts`'s direct-`dispatchRun` shape and
// `run-routes.test.ts`'s single shared recorder (`Tmux` and `runCcd` share
// one guarded runner, per `testDeps`'s own wiring), so ORDER between a ccd
// call and a tmux one is observable from one combined `calls` array.
import { describe, it, expect } from 'vitest';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { dispatchRun, type DispatchRunDeps } from '../src/coord/dispatch.js';
import { clearSender } from '../src/inject/send.js';
import type { Runner } from '../src/exec.js';
import { ACTOR_FLAGS_CAP, BROWSER_ROUTE_CAP, CCD_ARGV, ROUTE_ARGV_CAP, ROUTE_CAP, ROUTE_DEFAULT_CAP } from '../src/ccdargv.js';
import { configDirFor } from '../src/config.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { ROUTE_LANE_ONLY_FIELDS } from '../../shared/api.js';

const PROJECT = 'demo';
const LANE_ONLY_VALUE: Record<string, string> = { profile: 'coordinator', automem: 'off', compactwindow: '350000', precompact: 'refuse', poolset: 'pool-a', acctorder: 'claude-a', profiledigest: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', mailhold: '1795000000:coordinator.1', advisor: 'fable', kit: 'v1:shadow:reviewer:' + 'a'.repeat(64) + ':ccrc=builtin' };

/** A full registry row — same field set `run-routes.test.ts`'s own `seed`
 *  writes, so a fixture session reads exactly like a real ccd one. */
const seed = (home: string, id: string, over: Partial<Record<string, string>> = {}): void => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields: Record<string, string> = {
    wrapper: 'claude', project: PROJECT, workdir: `/w/${id}`, uuid: `u-${id}`, started: '1',
    workspace: id, branch: `ws/${id}`, base: 'origin/main', ...over,
  };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
};

/** The scripted `capture-pane` sequence a happy `sendPrompt('/clear')` needs —
 *  copied from `run-routes.test.ts`'s own `CLEAR_PANES`. */
const CLEAR_PANES = ['scrollback\n❯ \n', 'scrollback\n❯ /clear\n', 'scrollback\n❯ \n'];

interface RunnerCfg {
  /** ids `ws-add` fabricates in the registry, simulating `cmd_ws_add`. */
  wsAddCreates?: string[];
  /** Verbs that fail (`code: 1`) rather than succeed. */
  fail?: ReadonlySet<string>;
  panes?: string[];
}

/** One runner covering every verb this file's dispatches call — the ccd
 *  writes (`ws-add`/`ensure`/`ws-hold`/`route`) and the tmux calls the
 *  injected `/clear` makes — the same `Runner` shared between `runCcd` and
 *  `tmux` (`testDeps`'s own wiring), so `calls` is ONE combined, ordered log. */
function makeRunner(home: string, cfg: RunnerCfg = {}): { run: Runner; calls: string[][] } {
  const calls: string[][] = [];
  let capIdx = 0;
  const panes = cfg.panes ?? CLEAR_PANES;
  const run: Runner = async (_cmd, args) => {
    calls.push(args);
    const verb = args[0] ?? '';
    if (cfg.fail?.has(verb)) return { ran: true, code: 1, stdout: '', stderr: `${verb} failed` };
    if (verb === 'ws-add') {
      const ids = cfg.wsAddCreates ?? [`${PROJECT}-fresh`];
      for (const id of ids) seed(home, id);
      return { ran: true, code: 0, stdout: '', stderr: '' };
    }
    if (verb === 'capture-pane') {
      const p = panes[Math.min(capIdx, panes.length - 1)]!;
      capIdx++;
      return { ran: true, code: 0, stdout: p, stderr: '' };
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };   // ensure, ws-hold, route, send-keys, has-session…
  };
  return { run, calls };
}

const DEFAULT_VERBS = ['ws-add', 'ensure', 'ws-hold', ACTOR_FLAGS_CAP, ROUTE_ARGV_CAP, ROUTE_DEFAULT_CAP, ROUTE_CAP];

interface HarnessCfg extends RunnerCfg {
  wave?: 1 | 2;
  /** Set to open a wave N>=2 run already bound to an existing (seeded)
   *  session, the resume arm's own precondition. */
  sessionId?: string;
  ccdVerbs?: string[];
  kind?: 'work' | 'review';
}

const harness = async (cfg: HarnessCfg = {}) => {
  const home = mkTmp('ccrc-dispatch-route-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const opened = coord.openRun({
    program: 'p', title: 't', project: PROJECT, wave: cfg.wave ?? 1, waveOf: 2, claimedBy: 'c',
    ...(cfg.kind === undefined ? {} : { kind: cfg.kind }),
  });
  if (!('id' in opened)) throw new Error(`fixture openRun refused: ${JSON.stringify(opened)}`);
  if (cfg.sessionId !== undefined) {
    seed(home, cfg.sessionId);
    coord.setSession(opened.id, cfg.sessionId);
  }
  const { run, calls } = makeRunner(home, cfg);
  const base = testDeps(home, run);
  const deps: DispatchRunDeps = {
    ...base, coord,
    fleetState: { connected: true, downSince: null, ccdVerbs: cfg.ccdVerbs ?? DEFAULT_VERBS, rosterFp: null, build: null },
    configDir: (w: string) => configDirFor(base.cfg, w), turnVerdict: async () => 'idle' as const, sendClear: clearSender(base),
  };
  return {
    coord, deps, runId: opened.id, calls,
    dispatch: (route?: unknown) => dispatchRun(deps, opened.id, 'go', undefined, route),
    events: (): string[] =>
      coord.runEvents(opened.id).map((e) => e.detail).filter((d): d is string => d !== null),
  };
};

describe('dispatch writes the routing record it was given (routing spec §5.3, slice 4)', () => {
  it('wave 1, with route-argv-v1: ws-add carries --route pairs, in field order, before the project and dec', async () => {
    const h = await harness({ wave: 1, wsAddCreates: ['demo-quiet-basin'] });
    const out = await h.dispatch({ class: 'opus', effort: 'high' });
    expect(out).toMatchObject({ ok: true });
    expect(h.calls.filter((c) => c[0] === 'ws-add')).toEqual([
      ['ws-add', '--no-rc', '--route', 'class=opus', '--route', 'effort=high', PROJECT,
       '--surface', 'agent', '--actor', `run:${h.runId} dispatch`],
    ]);
    expect(h.events()).not.toContain('route-omitted:no-route-argv-cap');
    // routing spec §6 "Arms" (routing slice 5, Task 3): the seeded fields,
    // in ROUTE_WRITABLE_FIELDS order, recorded once the ws-add that carried
    // them succeeded.
    expect(h.events()).toContain('arm:class=opus effort=high');
  });

  it('wave 1, without route-argv-v1: no --route reaches ws-add, and the omission is journaled', async () => {
    const h = await harness({
      wave: 1, wsAddCreates: ['demo-quiet-mesa'],
      ccdVerbs: ['ws-add', 'ensure', 'ws-hold', ACTOR_FLAGS_CAP],
    });
    const out = await h.dispatch({ class: 'opus' });
    expect(out).toMatchObject({ ok: true });
    const wsAdd = h.calls.find((c) => c[0] === 'ws-add');
    expect(wsAdd, 'no ws-add call recorded').toBeDefined();
    expect(wsAdd).not.toContain('--route');
    expect(wsAdd).toEqual(['ws-add', '--no-rc', PROJECT, '--surface', 'agent', '--actor', `run:${h.runId} dispatch`]);
    expect(h.events()).toContain('route-omitted:no-route-argv-cap');
    // Nothing was seeded onto the argv, so nothing is recorded as an arm.
    expect(h.events().some((d) => d.startsWith('arm:'))).toBe(false);
  });

  it('wave 1: a route with no fields asked (an empty object) omits nothing and journals nothing', async () => {
    // `{}` is a real, distinct value from "never asked" — it parses ok with
    // zero keys and collapses to the identical no-routing argv, because there
    // is nothing to flag and nothing to have omitted.
    const h = await harness({
      wave: 1, wsAddCreates: ['demo-empty-route'],
      ccdVerbs: ['ws-add', 'ensure', 'ws-hold', ACTOR_FLAGS_CAP],
    });
    const out = await h.dispatch({});
    expect(out).toMatchObject({ ok: true });
    expect(h.calls.filter((c) => c[0] === 'ws-add')).toEqual([
      ['ws-add', '--no-rc', PROJECT, '--surface', 'agent', '--actor', `run:${h.runId} dispatch`],
    ]);
    expect(h.events()).not.toContain('route-omitted:no-route-argv-cap');
    // A route that named no fields collapses to `routeFields === null` —
    // there is nothing seeded, so there is nothing to arm.
    expect(h.events().some((d) => d.startsWith('arm:'))).toBe(false);
  });

  it('wave N>=2, with route-v1: the route verb precedes the /clear injection in the recorder\'s combined order', async () => {
    const h = await harness({ wave: 2, sessionId: 'demo-existing-route' });
    const out = await h.dispatch({ class: 'opus' });
    expect(out).toMatchObject({ ok: true, resumed: true, clearedAt: expect.any(Number) });
    const route = h.calls.find((c) => c[0] === 'route');
    // `--actor` only, NEVER `--surface`: `cmd_route`'s real parser has no
    // `--surface` case (`CCD_ARGV.route`'s own docstring measures it against
    // the binary) — sending it would die on the fleet.
    expect(route).toEqual([
      'route', '--session', 'demo-existing-route', '--set', 'class=opus',
      '--actor', `run:${h.runId} dispatch`,
    ]);
    const routeIdx = h.calls.indexOf(route!);
    const clearIdx = h.calls.findIndex((c) => c[0] === 'send-keys' && c.includes('-l') && c.includes('/clear'));
    expect(clearIdx, 'no /clear send-keys call found').toBeGreaterThan(-1);
    expect(routeIdx, 'the route verb must precede the /clear injection').toBeLessThan(clearIdx);
    expect(h.events()).not.toContain('route-omitted:no-route-v1-cap');
    expect(h.events()).toContain('arm:class=opus');
  });

  it('wave N>=2, two fields: EXACTLY ONE route argv, every --set pair in ROUTE_WRITABLE_FIELDS order, before the /clear', async () => {
    // FIX ROUND 2, finding #3 (controller ruling S4-R5). This was a loop of
    // one `ccd route` call per field, which forfeited the guarantee
    // `cmd_route` gives: it validates EVERY pair — shape, field membership,
    // `_route_valid`, and the class/effort pair check — before its write loop
    // touches the registry, so a refusal leaves the record untouched. Across
    // two calls it does not: `{class:'haiku', effort:'high'}` wrote
    // `class=haiku`, then died on the pair check, and dispatch returned
    // `fleetFailed` over a half-applied record. ONE argv is the fix, and
    // "exactly one" is the thing this case pins.
    //
    // THE KEYS ARE DELIBERATELY OUT OF ORDER (finding #1, folded in here):
    // `effort` is written first in the body and `class` must still lead on the
    // wire, because the pairs are walked over `ROUTE_WRITABLE_FIELDS`, not
    // `Object.keys(fields)`. Mutating `routeSet` to iterate the body's own
    // keys reds this line.
    const h = await harness({ wave: 2, sessionId: 'demo-existing-pair' });
    const out = await h.dispatch({ effort: 'high', class: 'opus' });
    expect(out).toMatchObject({ ok: true, resumed: true, clearedAt: expect.any(Number) });
    const routes = h.calls.filter((c) => c[0] === 'route');
    expect(routes).toEqual([[
      'route', '--session', 'demo-existing-pair',
      '--set', 'class=opus', '--set', 'effort=high',
      '--actor', `run:${h.runId} dispatch`,
    ]]);
    const clearIdx = h.calls.findIndex((c) => c[0] === 'send-keys' && c.includes('-l') && c.includes('/clear'));
    expect(clearIdx, 'no /clear send-keys call found').toBeGreaterThan(-1);
    expect(h.calls.indexOf(routes[0]!), 'the one route argv must precede the /clear').toBeLessThan(clearIdx);
    // The arm record ALSO follows ROUTE_WRITABLE_FIELDS order, not the
    // body's own (`effort` first, `class` second).
    expect(h.events()).toContain('arm:class=opus effort=high');
  });

  it('wave N>=2, two fields refused: fleetFailed, no /clear, and only the ONE argv was ever sent', async () => {
    // The refusal half of the same guarantee. Nothing here can observe ccd's
    // registry (the runner is a double), but it can observe the thing that
    // MAKES the guarantee true on a real box: there is one argv to refuse, so
    // there is no second call whose refusal could follow a first call's write.
    const h = await harness({ wave: 2, sessionId: 'demo-pair-refused', fail: new Set(['route']) });
    const out = await h.dispatch({ effort: 'high', class: 'haiku' });
    expect(out).toMatchObject({ ok: false, kind: 'fleetFailed', stderr: 'route failed' });
    expect(h.calls.filter((c) => c[0] === 'route')).toHaveLength(1);
    expect(h.calls.some((c) => c[0] === 'send-keys' && c.includes('/clear'))).toBe(false);
    const row = h.coord.run(h.runId);
    expect(row.ok && row.run?.state).toBe('planned');
    // The route verb itself failed — routing was never seeded, so no arm.
    expect(h.events().some((d) => d.startsWith('arm:'))).toBe(false);
  });

  it('CCD_ARGV.routeSet refuses to build an argv with no --set pair at all', () => {
    // `cmd_route` dies on `${#sets[@]} -gt 0`, so a zero-field argv is a
    // guaranteed 502 — a programming error at the seam that knows, never a
    // body-reachable condition (`routeFieldsOrNull` collapses `{}` to `null`
    // long before this). Pinned so the throw cannot be quietly softened into
    // an argv the fleet refuses.
    expect(() => CCD_ARGV.routeSet('demo-quiet-basin', {})).toThrow(/no fields to set/);
  });

  it('wave N>=2, without route-v1: no route call fires, the omission is journaled, and /clear still proceeds', async () => {
    const h = await harness({
      wave: 2, sessionId: 'demo-existing-noroute',
      ccdVerbs: ['ws-add', 'ensure', 'ws-hold', ACTOR_FLAGS_CAP, ROUTE_ARGV_CAP],
    });
    const out = await h.dispatch({ class: 'opus' });
    expect(out).toMatchObject({ ok: true, resumed: true, clearedAt: expect.any(Number) });
    expect(h.calls.some((c) => c[0] === 'route')).toBe(false);
    expect(h.calls.some((c) => c[0] === 'send-keys' && c.includes('-l') && c.includes('/clear'))).toBe(true);
    expect(h.events()).toContain('route-omitted:no-route-v1-cap');
    expect(h.events().some((d) => d.startsWith('arm:'))).toBe(false);
  });

  it('wave N>=2: a refused route verb reports fleetFailed, never clears, and leaves the run planned', async () => {
    const h = await harness({ wave: 2, sessionId: 'demo-existing-refused', fail: new Set(['route']) });
    const out = await h.dispatch({ class: 'opus' });
    expect(out).toMatchObject({ ok: false, kind: 'fleetFailed', stderr: 'route failed' });
    expect(h.calls.some((c) => c[0] === 'send-keys' && c.includes('/clear'))).toBe(false);
    const row = h.coord.run(h.runId);
    expect(row.ok && row.run?.state).toBe('planned');
    expect(h.events().some((d) => d.startsWith('arm:'))).toBe(false);
  });

  it('a malformed route is refused before any fleet act — no ccd call, no tmux call', async () => {
    const h = await harness({ wave: 1 });
    const out = await h.dispatch({ nope: 'x' });
    expect(out).toEqual({ ok: false, kind: 'bad-request', detail: 'route: unknown-field nope' });
    expect(h.calls).toEqual([]);
  });

  it('a route naming a launch-profile field is refused lane-only, naming it, before any fleet act (Overlord W1a, F1)', async () => {
    expect(ROUTE_LANE_ONLY_FIELDS).toHaveLength(10);   // the launch profile's three, the compaction piece's precompact, the pool set's poolset and acctorder (Overlord W1), the W1 sandbox's profiledigest and the mid-turn mail hold's mailhold (and the coordinator advisor's advisor, D-8967)
    for (const field of ROUTE_LANE_ONLY_FIELDS) {
      const h = await harness({ wave: 1 });
      const out = await h.dispatch({ class: 'opus', [field]: LANE_ONLY_VALUE[field] });
      expect(out, field).toEqual({ ok: false, kind: 'bad-request', detail: `route: lane-only ${field}` });
      expect(h.calls).toEqual([]);
    }
  }, 60_000);   // one harness per lane-only field, about 3.5 s each: six fields passed the 20 s default (Overlord W1)

  it('a route naming a ccd-only field (degraded/inert) is unknown-field too', async () => {
    const h = await harness({ wave: 1 });
    const out = await h.dispatch({ degraded: 'opus' });
    expect(out).toEqual({ ok: false, kind: 'bad-request', detail: 'route: unknown-field degraded' });
    expect(h.calls).toEqual([]);
  });

  it('an absent route sends the argv byte for byte identical whether the parameter is omitted or explicitly undefined', async () => {
    const h1 = await harness({ wave: 1, wsAddCreates: ['demo-noparam'] });
    // FOUR arguments — no fifth at all — the exact call shape a pre-Task-3
    // caller (or a caller with nothing to route) still makes.
    await dispatchRun(h1.deps, h1.runId, 'go', undefined);
    const wsAdd1 = h1.calls.find((c) => c[0] === 'ws-add')!;

    const h2 = await harness({ wave: 1, wsAddCreates: ['demo-explicit-undefined'] });
    const wsAdd2Out = await h2.dispatch(undefined);
    expect(wsAdd2Out).toMatchObject({ ok: true });
    const wsAdd2 = h2.calls.find((c) => c[0] === 'ws-add')!;

    // Normalise the one token that legitimately differs between the two runs
    // (the `--actor` value names each run's own numeric id) before comparing.
    const normalise = (argv: readonly string[], id: number): string[] =>
      argv.map((t) => (t === `run:${id} dispatch` ? 'run:<id> dispatch' : t));
    expect(normalise(wsAdd1, h1.runId)).toEqual(normalise(wsAdd2, h2.runId));
    // D-6794: "absent" now means the run kind's table row, the same in both spellings.
    expect(wsAdd1).toContain('--route');
  });
});

describe('a dispatch with no route gets its run kind\'s row (D-6794)', () => {
  const WORK_ROW = ['--route', 'class=opus', '--route', 'effort=high', '--route', 'subagent=sonnet',
    '--route', 'workflow=off', '--route', 'compact=40'];
  const REVIEW_ROW = ['--route', 'class=sonnet', '--route', 'effort=high', '--route', 'subagent=sonnet',
    '--route', 'workflow=on', '--route', 'compact=40'];

  it('a work dispatch with no route gets the work row', async () => {
    const h = await harness({ wave: 1, wsAddCreates: ['demo-work-default'] });
    expect(await h.dispatch()).toMatchObject({ ok: true });
    expect(h.calls.find((c) => c[0] === 'ws-add')!.slice(1, 2 + WORK_ROW.length)).toEqual(['--no-rc', ...WORK_ROW]);
  });

  it('a review dispatch with no route gets the review row', async () => {
    const h = await harness({ wave: 1, kind: 'review', wsAddCreates: ['demo-review-default'] });
    expect(await h.dispatch()).toMatchObject({ ok: true });
    expect(h.calls.find((c) => c[0] === 'ws-add')!.slice(1, 2 + REVIEW_ROW.length)).toEqual(['--no-rc', ...REVIEW_ROW]);
  });

  it('the default row rides --route-default so ccd places by its class as a preference, never a refusal (seven-day ceiling)', async () => {
    const h = await harness({ wave: 1, wsAddCreates: ['demo-ceiling'] });
    expect(await h.dispatch()).toMatchObject({ ok: true });
    const argv = h.calls.find((c) => c[0] === 'ws-add')!;
    expect(argv).toContain('--route-default');
    expect(argv.indexOf('--route-default')).toBeLessThan(argv.indexOf(PROJECT));
    const r = await harness({ wave: 1, kind: 'review', wsAddCreates: ['demo-ceiling-review'] });
    expect(await r.dispatch()).toMatchObject({ ok: true });
    expect(r.calls.find((c) => c[0] === 'ws-add')).toContain('--route-default');
  });

  it('a route the coordinator passed never carries --route-default: an explicit class is strict', async () => {
    const h = await harness({ wave: 1, wsAddCreates: ['demo-typed'] });
    expect(await h.dispatch({ class: 'opus' })).toMatchObject({ ok: true });
    expect(h.calls.find((c) => c[0] === 'ws-add')).not.toContain('--route-default');
  });

  it('a ccd without route-default-v1 gets NO default route at all (the pre-D-6794 argv), journalled', async () => {
    const h = await harness({ wave: 1, wsAddCreates: ['demo-old-ccd'],
      ccdVerbs: ['ws-add', 'ensure', 'ws-hold', ACTOR_FLAGS_CAP, ROUTE_ARGV_CAP, ROUTE_CAP] });
    expect(await h.dispatch()).toMatchObject({ ok: true });
    const argv = h.calls.find((c) => c[0] === 'ws-add')!;
    expect(argv).not.toContain('--route');
    expect(argv).not.toContain('--route-default');
    expect(h.events()).toContain('route-omitted:no-route-default-cap');
    expect(h.events().filter((e) => e.startsWith('route-defaulted') || e.startsWith('arm:'))).toEqual([]);
  });

  it('a route the coordinator passed is untouched, and nothing is journaled as defaulted', async () => {
    const h = await harness({ wave: 1, kind: 'review', wsAddCreates: ['demo-passed-route'] });
    expect(await h.dispatch({ effort: 'low' })).toMatchObject({ ok: true });
    expect(h.calls.find((c) => c[0] === 'ws-add')).toEqual(
      ['ws-add', '--no-rc', '--route', 'effort=low', PROJECT, '--surface', 'agent', '--actor', `run:${h.runId} dispatch`]);
    expect(h.events().filter((e) => e.startsWith('route-defaulted'))).toEqual([]);
  });

  it('an empty passed route is a passed route: not filled', async () => {
    const h = await harness({ wave: 1, wsAddCreates: ['demo-empty-passed'] });
    expect(await h.dispatch({})).toMatchObject({ ok: true });
    expect(h.calls.find((c) => c[0] === 'ws-add')).not.toContain('--route');
    expect(h.events().filter((e) => e.startsWith('route-defaulted'))).toEqual([]);
  });

  it('the journal row is written, once, naming the kind', async () => {
    const h = await harness({ wave: 1, wsAddCreates: ['demo-journal'] });
    await h.dispatch();
    expect(h.events().filter((e) => e.startsWith('route-defaulted'))).toEqual(['route-defaulted:work']);
    expect(h.events()).toContain('arm:class=opus effort=high subagent=sonnet workflow=off compact=40');
    const r = await harness({ wave: 1, kind: 'review', wsAddCreates: ['demo-journal-review'] });
    await r.dispatch();
    expect(r.events().filter((e) => e.startsWith('route-defaulted'))).toEqual(['route-defaulted:review']);
  });

  it('a resumed wave N>=2 with no route keeps its session record: no route verb, no journal row', async () => {
    const h = await harness({ wave: 2, sessionId: 'demo-existing-default' });
    expect(await h.dispatch()).toMatchObject({ ok: true });
    expect(h.calls.filter((c) => c[0] === 'route')).toEqual([]);
    expect(h.events().filter((e) => e.startsWith('route-defaulted') || e.startsWith('arm:'))).toEqual([]);
  });

  it('a session escalated by the ladder keeps its escalation after an unrouted wave-2 dispatch', async () => {
    const h = await harness({ wave: 2, sessionId: 'demo-escalated' });
    // The ladder's write (`POST /api/runs/:id/route`, `kind: ceiling`) lands in the registry through `ccd route`.
    const field = path.join(h.deps.cfg.home, '.cc-sessions', 'demo-escalated.class');
    writeFileSync(field, 'fable');
    expect(await h.dispatch()).toMatchObject({ ok: true });
    expect(h.calls.filter((c) => c[0] === 'route')).toEqual([]);
    expect(readFileSync(field, 'utf8')).toBe('fable');
  });
});

describe('the browser route field (D-8121): sent only to a box that takes it', () => {
  it('a box with browser-route-v1 gets `--route browser=on` on the minting argv', async () => {
    const h = await harness({ wave: 1, wsAddCreates: ['demo-browser'], ccdVerbs: [...DEFAULT_VERBS, BROWSER_ROUTE_CAP] });
    expect(await h.dispatch({ class: 'opus', browser: 'on' })).toMatchObject({ ok: true });
    const argv = h.calls.find((c) => c[0] === 'ws-add')!;
    expect(argv.join(' ')).toContain('--route browser=on');
    expect(argv.join(' ')).toContain('--route class=opus');
    expect(h.events()).not.toContain('route-omitted:no-browser-route-cap');
  });

  it('a box without it gets the rest of the route, and the omission is journalled', async () => {
    const h = await harness({ wave: 1, wsAddCreates: ['demo-browser-old'] });
    expect(await h.dispatch({ class: 'opus', browser: 'on' })).toMatchObject({ ok: true });
    const argv = h.calls.find((c) => c[0] === 'ws-add')!;
    expect(argv.join(' ')).not.toContain('browser');
    expect(argv.join(' ')).toContain('--route class=opus');
    expect(h.events()).toContain('route-omitted:no-browser-route-cap');
  });

  const WORK_ROW = ['--route', 'class=opus', '--route', 'effort=high', '--route', 'subagent=sonnet',
    '--route', 'workflow=off', '--route', 'compact=40'];

  it('a fresh dispatch whose route names only browser keeps its run kind\'s row, with --route-default', async () => {
    const h = await harness({ wave: 1, wsAddCreates: ['demo-browser-row'], ccdVerbs: [...DEFAULT_VERBS, BROWSER_ROUTE_CAP] });
    expect(await h.dispatch({ browser: 'on' })).toMatchObject({ ok: true });
    const argv = h.calls.find((c) => c[0] === 'ws-add')!;
    expect(argv.slice(1, 2 + WORK_ROW.length + 2)).toEqual(['--no-rc', ...WORK_ROW, '--route', 'browser=on']);
    expect(argv).toContain('--route-default');
    expect(h.events().filter((e) => e.startsWith('route-defaulted'))).toEqual(['route-defaulted:work']);
  });

  it('a route of browser and any routing field is the coordinator\'s answer: no row, no --route-default', async () => {
    const h = await harness({ wave: 1, wsAddCreates: ['demo-browser-typed'], ccdVerbs: [...DEFAULT_VERBS, BROWSER_ROUTE_CAP] });
    expect(await h.dispatch({ effort: 'low', browser: 'on' })).toMatchObject({ ok: true });
    const argv = h.calls.find((c) => c[0] === 'ws-add')!;
    expect(argv.slice(1, 6)).toEqual(['--no-rc', '--route', 'effort=low', '--route', 'browser=on']);
    expect(argv).not.toContain('--route-default');
    expect(h.events().filter((e) => e.startsWith('route-defaulted'))).toEqual([]);
  });

  it('a route of browser alone on a box without it gets the row without browser, and the omission is journalled', async () => {
    const h = await harness({ wave: 1, wsAddCreates: ['demo-browser-only'] });
    expect(await h.dispatch({ browser: 'on' })).toMatchObject({ ok: true });
    const argv = h.calls.find((c) => c[0] === 'ws-add')!;
    expect(argv.join(' ')).not.toContain('browser');
    expect(argv.slice(1, 2 + WORK_ROW.length)).toEqual(['--no-rc', ...WORK_ROW]);
    expect(h.events()).toContain('route-omitted:no-browser-route-cap');
  });

  it('a ccd without route-default-v1 still gets the browser the coordinator named, and no row', async () => {
    const h = await harness({ wave: 1, wsAddCreates: ['demo-browser-nodef'],
      ccdVerbs: ['ws-add', 'ensure', 'ws-hold', ACTOR_FLAGS_CAP, ROUTE_ARGV_CAP, ROUTE_CAP, BROWSER_ROUTE_CAP] });
    expect(await h.dispatch({ browser: 'on' })).toMatchObject({ ok: true });
    const argv = h.calls.find((c) => c[0] === 'ws-add')!;
    expect(argv.slice(1, 4)).toEqual(['--no-rc', '--route', 'browser=on']);
    expect(argv).not.toContain('--route-default');
    expect(argv.join(' ')).not.toContain('class=');
    expect(h.events()).toContain('route-omitted:no-route-default-cap');
    expect(h.events().filter((e) => e.startsWith('route-defaulted'))).toEqual([]);
  });

  it('a resumed wave whose route names only browser writes that field alone: its record is not re-defaulted', async () => {
    const h = await harness({ wave: 2, sessionId: 'demo-browser-resumed', ccdVerbs: [...DEFAULT_VERBS, BROWSER_ROUTE_CAP] });
    expect(await h.dispatch({ browser: 'on' })).toMatchObject({ ok: true });
    const routeCalls = h.calls.filter((c) => c[0] === 'route');
    expect(routeCalls).toHaveLength(1);
    expect(routeCalls[0]!.join(' ')).toContain('--set browser=on');
    expect(routeCalls[0]!.join(' ')).not.toContain('class=');
    expect(h.events().filter((e) => e.startsWith('route-defaulted'))).toEqual([]);
  });
});
