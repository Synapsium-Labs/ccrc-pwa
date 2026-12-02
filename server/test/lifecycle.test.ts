import { describe, it, expect } from 'vitest';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { loadConfig, type CcrcConfig } from '../src/config.js';
import { Tmux, UNMEASURED, type Runner } from '../src/exec.js';
import { localIO } from '../src/io.js';
import { ccd, ccdEnding, ccdRunner, cutShort, listProjects, type CcdEnding, type CcdResult } from '../src/lifecycle.js';
import { CCD_ARGV } from '../src/ccdargv.js';
import { readLocalCcdCaps } from '../src/localcaps.js';
import { KeyedQueue } from '../src/inject/queue.js';
import type { BuildInfo } from '../../shared/buildinfo.js';
import { LIFECYCLE } from '../../shared/lifecycle.js';
import { WORKSPACE_TRANSITIONS } from '../../shared/workspaceTransitions.js';
import { RUN_PREFIX, RUN_QUIET_S } from './run-tmp.globalsetup.mjs';
import { mkTmp } from './tmpHelpers.js';
import { seedRoster } from './helpers.js';
import type { FleetReadiness } from '../src/readiness.js';
import { parseOpMarker, parsePassMarker } from '../../ccd/history/lib.mjs';
import { fakeTime } from './fakeTime.js';

const ID = 'claude9-Project-F';
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const seedSession = (home: string, id: string, fields: Record<string, string>) => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
};

const seedDefault = (home: string) =>
  seedSession(home, ID, {
    wrapper: 'claude9',
    project: 'Project-F',
    workdir: '/data/projects/Project-F',
    uuid: '1'.repeat(36),
    started: '1',
  });

/** D-5240: the swap route reads the turn (`turnVerdictFor`) before the queue and inside it, fail-closed, and this
 *  file's session runs on `claude9`, an account the test roster does not carry, which reads `unmeasured`. A swap case
 *  here is about argv, queueing and the 502, so it moves the row onto a roster account and proves the pane gone: a
 *  verdict of `idle` with no further read (`swap-route-busy.test.ts` owns busy and unmeasured). */
const swappable = (home: string): void => {
  writeFileSync(path.join(home, '.cc-sessions', `${ID}.wrapper`), 'claude');
};
const PANE_GONE = (args: string[]) => ({ ran: true as const, code: 1, stdout: '', stderr: `can't find session: ${args[2] ?? ''}` });

/** Server over a seeded one-session registry; every exec succeeds (or fails with stderr 'boom').
 *  `ccdVerbs`, when given, seeds a real `fleetState` (mirroring
 *  `coord-pause-route.test.ts`'s own pattern) — the shape a skew test needs
 *  to prove the server's DECISION, not just its argv. */
async function makeApp(
  opts: {
    fail?: boolean; projectsRoot?: string; ccdVerbs?: string[] | null;
    /** F3: what `watcher?.currentReadiness()` answers. Omit for NO watcher at
     *  all (the shape a test app has had until now); pass `undefined`
     *  explicitly via `unswept: true` for a watcher that has not swept yet. */
    readiness?: FleetReadiness;
    unswept?: boolean;
    /** F3: the `ledgerFloor` port the route reads per project. */
    coord?: unknown;
    /** D-5240: a session the swap route's turn gate reads `idle` (`swappable`); tmux calls are then not recorded. */
    swapIdle?: boolean;
  } = {},
): Promise<{
  app: FastifyInstance;
  calls: string[][];
  cfg: CcrcConfig;
  home: string;
}> {
  const home = mkTmp('ccrc-');
  seedRoster(home);
  seedDefault(home);
  const calls: string[][] = [];
  if (opts.swapIdle) swappable(home);
  const run: Runner = async (cmd, args) => {
    if (opts.swapIdle && args[0] === 'has-session') return PANE_GONE(args);
    calls.push([cmd, ...args]);
    if (opts.fail) return { ran: true as const, code: 1, stdout: '', stderr: 'boom' };
    // A real pane pid, as routes.test.ts's makeApp gives: since D-5234 a null pid on an alive pane is an unmeasured
    // row, which the archive door refuses `status-unknown` (D-5274).
    if (args[0] === 'list-panes') return { ran: true as const, code: 0, stdout: '4242\n', stderr: '' };
    return { ran: true as const, code: 0, stdout: '', stderr: '' };
  };
  const env: NodeJS.ProcessEnv = { CCRC_HOME: home };
  if (opts.projectsRoot) env.CCRC_PROJECTS_ROOT = opts.projectsRoot;
  const cfg = loadConfig(env);
  const watcher = (opts.readiness !== undefined || opts.unswept)
    // Task 4 (board placement wave 1): `currentProjectRepos()` rides beside
    // `currentReadiness()` on the same double — the route calls both
    // unconditionally, so a watcher stub missing either throws inside the
    // route rather than answering `unmeasured`. Empty map: no test in this
    // file measures a repo, only that the key is present and defaulted.
    // D-6436: and `currentFleetListing()`, null here (no listing), so the route reads the registry itself as before.
    ? ({ currentReadiness: () => opts.readiness, currentProjectRepos: () => new Map(), currentFleetListing: () => null, currentLimits: () => null, currentProjectPoolsRead: () => null, stop: () => {}, serverCapsSettled: async () => {} } as never)
    : undefined;
  const app = await buildServer({
    cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIO, queue: new KeyedQueue(),
    ...(opts.coord !== undefined ? { coord: opts.coord } : {}),
    ...(opts.ccdVerbs !== undefined
      ? { fleetState: { connected: true, downSince: null, ccdVerbs: opts.ccdVerbs, rosterFp: null, build: null } }
      : {}),
  } as never, undefined, watcher);
  return { app, calls, cfg, home };
}

describe('lifecycle routes', () => {
  it('POST /api/sessions defaults to ccd enable', async () => {
    const { app, calls, cfg } = await makeApp();
    const res = await app.inject({
      method: 'POST',
      url: '/api/sessions',
      payload: { wrapper: 'claude', project: 'foo' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    expect(calls).toEqual([[cfg.ccdBin, 'enable', 'claude', 'foo']]);
    await app.close();
  });

  it('POST /api/sessions with enable:false and workdir uses ccd start with the workdir arg', async () => {
    const { app, calls, cfg } = await makeApp();
    const res = await app.inject({
      method: 'POST',
      url: '/api/sessions',
      payload: { wrapper: 'claude', project: 'foo', workdir: '/data/projects/foo', enable: false },
    });
    expect(res.statusCode).toBe(200);
    expect(calls).toEqual([[cfg.ccdBin, 'start', 'claude', 'foo', '/data/projects/foo']]);
    await app.close();
  });

  it('POST /api/sessions/:id/ensure passes the id through', async () => {
    const { app, calls, cfg } = await makeApp();
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/ensure`, payload: {} });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    expect(calls).toEqual([[cfg.ccdBin, 'ensure', ID]]);
    await app.close();
  });

  it('POST /api/sessions/:id/stop derives wrapper+project from the registry', async () => {
    // ccdVerbs explicit here (fix round 3): this test is about the
    // wrapper/project derivation, not the capability gate, so it states a
    // capability-granted fleet outright rather than relying on the
    // no-evidence default's polarity, which is what the dedicated
    // asymmetric-default test below exists to pin.
    const { app, calls, cfg } = await makeApp({ ccdVerbs: ['start', 'enable', 'ensure', 'stop', 'swap', 'stop-surface'] });
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/stop`, payload: {} });
    expect(res.statusCode).toBe(200);
    expect(calls).toEqual([[cfg.ccdBin, 'stop', '--surface', 'pwa', 'claude9', 'Project-F']]);
    await app.close();
  });

  // Fix round 2 (task 14 follow-up, Important #1): the SKEW CASE the plan
  // owner named directly. Round 1 sent `--surface pwa` unconditionally,
  // measured against `origin/main`'s real pre-flag ccd (which this repo
  // still deploys until BOTH `deploy/deploy.sh` targets have run, since only
  // the agent target installs ccd and neither cross-checks the other's
  // version): `ccd stop <id> --surface pwa` parses on that ccd as a
  // TWO-ARGUMENT stop of a session literally named `<id>---surface`, exit 0,
  // real session untouched. Reproduced directly (not just reasoned about,
  // per DISPATCH-CONTEXT's own rule) against `origin/main:ccd/ccd` under a
  // scratch HOME:
  //   cmd_stop demo-quiet-mesa --surface pwa
  //   -> systemctl --user disable --now claude-session@demo-quiet-mesa---surface
  //   -> tmux kill-session -t cc-demo-quiet-mesa---surface
  //   -> stopped demo-quiet-mesa---surface   rc=0
  // and the SAME old binary given the fallback bare argv instead:
  //   cmd_stop demo-quiet-mesa
  //   -> systemctl --user disable --now claude-session@demo-quiet-mesa
  //   -> tmux kill-session -t cc-demo-quiet-mesa
  //   -> stopped demo-quiet-mesa   rc=0
  // — the REAL session, correctly. `ccdVerbs` without `stop-surface` is
  // exactly the shape the agent reports for that old ccd (it lists `stop`
  // but never prints the new capability token), so this test drives the
  // SAME decision the route makes in that real deployment window.
  // Since path identity W1a a flagged stop puts the pair FIRST
  // (`stop --surface pwa <id>`, spec §2.4); the trailing spelling above is
  // the measured history. The rule this test pins is unchanged: a ccd that
  // never advertised stop-surface is sent no flag, in either position.
  it('a fleet ccd that does not advertise stop-surface gets the bare argv old ccd understands (the skew case)', async () => {
    const { app, calls, cfg } = await makeApp({ ccdVerbs: ['start', 'enable', 'ensure', 'stop', 'swap'] });
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/stop`, payload: {} });
    // The genuinely load-bearing assertion: this must be 200 because the
    // bare argv sent is one old ccd ACTUALLY EXECUTES, not a 200 papering
    // over a no-op — the whole point is that the fallback is a real stop,
    // not a degraded failure.
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    expect(calls).toEqual([[cfg.ccdBin, 'stop', 'claude9', 'Project-F']]);
    await app.close();
  });

  it('a fleet ccd that DOES advertise stop-surface still gets --surface pwa (the capability check is not a permanent regression)', async () => {
    const { app, calls, cfg } = await makeApp({
      ccdVerbs: ['start', 'enable', 'ensure', 'stop', 'swap', 'stop-surface'],
    });
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/stop`, payload: {} });
    expect(res.statusCode).toBe(200);
    expect(calls).toEqual([[cfg.ccdBin, 'stop', '--surface', 'pwa', 'claude9', 'Project-F']]);
    await app.close();
  });

  // Fix round 3 (task 14 follow-up, Important #2): REVERSED from round 2's
  // version of this test. The plan owner's ruling: for every OTHER gated
  // verb, guessing wrong on no evidence costs a LOUD failure (ccd's own
  // usage refusal, a 502) — permitting is the safe default there. For
  // `--surface`, guessing wrong costs a SILENT SUCCESS (old ccd parses
  // `--surface pwa` as a second positional and "stops" a session named
  // `<id>---surface`, exit 0, the real session untouched). Asymmetric
  // costs demand an asymmetric default: `stopSurfaceSupported` answers
  // `false` on no evidence, `verbSupported`'s own null-permits policy is
  // UNCHANGED for everything else (this test's neighbours below still
  // exercise ordinary verb gates the old way).
  it('no evidence at all (ccdVerbs: null) sends the bare argv, never --surface — asymmetric cost, asymmetric default', async () => {
    const { app, calls, cfg } = await makeApp({ ccdVerbs: null });
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/stop`, payload: {} });
    // Still 200 — the bare argv is one every ccd generation understands, so
    // the stop still genuinely happens. Only the DECLARATION is withheld.
    expect(res.statusCode).toBe(200);
    expect(calls).toEqual([[cfg.ccdBin, 'stop', 'claude9', 'Project-F']]);
    await app.close();
  });

  it('POST /api/sessions/:id/stop uses the id-prefix wrapper, not a swapped registry wrapper', async () => {
    // After `ccd swap`, the registry `wrapper` field flips to the new account but
    // the session id and tmux name keep the ORIGINAL wrapper prefix
    // (claude9-cctest). Stop must target the id's prefix wrapper so ccd recomputes
    // the correct id — using the swapped wrapper would kill a nonexistent session
    // and leave the real one alive.
    const home = mkTmp('ccrc-');
    seedRoster(home);
    seedSession(home, 'claude9-cctest', {
      wrapper: 'claude',            // swapped to claude…
      project: 'cctest',
      workdir: '/data/projects/cctest',
      uuid: '2'.repeat(36),
      started: '1',
      lastswap: '1784650000',
    });
    const calls: string[][] = [];
    const run: Runner = async (cmd, args) => { calls.push([cmd, ...args]); return { ran: true as const, code: 0, stdout: '', stderr: '' }; };
    const cfg = loadConfig({ CCRC_HOME: home });
    // ccdVerbs explicit (fix round 3): this test is about wrapper-prefix
    // resolution, not the capability gate.
    const app = await buildServer({
      cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIO, queue: new KeyedQueue(), time: fakeTime().ports,
      fleetState: { connected: true, downSince: null, ccdVerbs: ['stop', 'stop-surface'], rosterFp: null, build: null },
    });
    const res = await app.inject({ method: 'POST', url: '/api/sessions/claude9-cctest/stop', payload: {} });
    expect(res.statusCode).toBe(200);
    // …but stop must still target claude9-cctest, not claude-cctest.
    expect(calls).toEqual([[cfg.ccdBin, 'stop', '--surface', 'pwa', 'claude9', 'cctest']]);
    await app.close();
  });

  it('POST /api/sessions/:id/stop passes a WORKSPACE id whole, never a reversed one', async () => {
    // A workspace id is `<project>-<slug>`, not `<wrapper>-<project>`. Reversing
    // it cannot work: `project-j-quiet-mesa` does not end in `-project-j`, so the
    // prefix rule falls through to rec.wrapper and ccd recomputes
    // `claude-project-j` — a DIFFERENT, live session. It would then kill tmux
    // cc-claude-project-j and disable claude-session@claude-project-j, exit 0, and
    // the PWA would report success while the workspace kept running.
    const home = mkTmp('ccrc-');
    seedRoster(home);
    seedSession(home, 'project-j-quiet-mesa', {
      wrapper: 'claude',
      project: 'project-j',
      workspace: 'quiet-mesa',
      workdir: '/home/u/worktrees/project-j/quiet-mesa',
      uuid: '3'.repeat(36),
      started: '1',
    });
    const calls: string[][] = [];
    const run: Runner = async (cmd, args) => { calls.push([cmd, ...args]); return { ran: true as const, code: 0, stdout: '', stderr: '' }; };
    const cfg = loadConfig({ CCRC_HOME: home });
    // ccdVerbs explicit (fix round 3): this test is about workspace-id
    // handling, not the capability gate.
    const app = await buildServer({
      cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIO, queue: new KeyedQueue(), time: fakeTime().ports,
      fleetState: { connected: true, downSince: null, ccdVerbs: ['stop', 'stop-surface'], rosterFp: null, build: null },
    });
    const res = await app.inject({ method: 'POST', url: '/api/sessions/project-j-quiet-mesa/stop', payload: {} });
    expect(res.statusCode).toBe(200);
    expect(calls).toEqual([[cfg.ccdBin, 'stop', '--surface', 'pwa', 'project-j-quiet-mesa']]);
    await app.close();
  });

  it('POST /api/sessions/:id/stop on an unknown id returns 404 without calling ccd', async () => {
    const { app, calls } = await makeApp();
    const res = await app.inject({ method: 'POST', url: '/api/sessions/nope/stop', payload: {} });
    expect(res.statusCode).toBe(404);
    expect(calls).toEqual([]);
    await app.close();
  });

  it('POST /api/sessions/:id/swap sends exact argv', async () => {
    const { app, calls, cfg } = await makeApp({ swapIdle: true });
    const res = await app.inject({
      method: 'POST',
      url: `/api/sessions/${ID}/swap`,
      payload: { wrapper: 'claude' },
    });
    expect(res.statusCode).toBe(200);
    expect(calls).toEqual([[cfg.ccdBin, 'swap', ID, 'claude']]);
    await app.close();
  });

  it('a failing ccd maps to 502 with stderr', async () => {
    const { app } = await makeApp({ fail: true, swapIdle: true });
    const res = await app.inject({
      method: 'POST',
      url: `/api/sessions/${ID}/swap`,
      payload: { wrapper: 'claude' },
    });
    expect(res.statusCode).toBe(502);
    expect(res.json()).toEqual({ ok: false, stderr: 'boom' });
    await app.close();
  });

  // D-2177: `cmd_swap` was NOT serialized against `answerAsk`'s
  // capture-then-send window — every other write route (`sendPrompt`,
  // `answerDialog`, `answerAsk` itself) already shares ONE per-session
  // `KeyedQueue` (`sendDeps`/`askDeps`, built once in server.ts). Modelled
  // directly rather than by inspecting source: hold the queue slot for this
  // session with a pending function (standing in for an in-flight `answerAsk`
  // between its pane capture and its keystroke) and prove the swap route's own
  // `ccd swap` call does not run until that function resolves — the pre-fix
  // shape, where swap bypassed the queue entirely, would run its ccd call
  // immediately instead.
  //
  // CORRECTED: this entry originally called `cmd_swap` "the one
  // live-pane-destroying operation" outside the queue, and it is not the one.
  // `POST /api/sessions/:id/stop` and `POST /api/sessions/:id/archive` both
  // reach ccd verbs that end in the same `_ws_unsupervise` + `tmux
  // kill-session` pair (`grep -n '^cmd_stop()\|^cmd_ws_archive()' ccd/ccd`)
  // and both still go straight through `runCcdOr502`. What is narrower and
  // true is that a swap is the pane-destroying write that is supposed to
  // PRESERVE the conversation it interrupts.
  it('POST /api/sessions/:id/swap serializes through the SAME per-session KeyedQueue as answerAsk (D-2177)', async () => {
    const home = mkTmp('ccrc-');
    seedRoster(home);
    seedDefault(home);
    swappable(home);
    const order: string[] = [];
    const run: Runner = async (_cmd, args) => {
      if (args[0] === 'has-session') return PANE_GONE(args);
      order.push(args.join(' '));
      return { ran: true as const, code: 0, stdout: '', stderr: '' };
    };
    const cfg = loadConfig({ CCRC_HOME: home });
    // Recording, so the enqueue itself is observable — see the wait below.
    const enqueued: string[] = [];
    const queue = new (class extends KeyedQueue {
      override run<T>(key: string, fn: () => Promise<T>): Promise<T> {
        enqueued.push(key);
        return super.run(key, fn);
      }
    })();
    const app = await buildServer({
      cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIO, queue, time: fakeTime().ports,
    });

    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    const heldRun = queue.run(ID, async () => { order.push('held-start'); await held; order.push('held-end'); });

    const swapPromise = app.inject({
      method: 'POST',
      url: `/api/sessions/${ID}/swap`,
      payload: { wrapper: 'claude' },
    });

    // WAIT FOR THE ENQUEUE, NOT FOR A CLOCK. This used to sleep 20 ms and
    // argue that "an unserialized swap has nothing async blocking it before
    // its ccd call, so this is ample time for it to have run if it bypassed
    // the queue". That premise was true when this case was written and is
    // FALSE since account-pools wave 3 landed: the route now awaits
    // `readSessionRecord`, a registry `readdir` and `readProjectPools` before
    // it reaches the queue, so on a loaded box a bypassing mutant could still
    // be inside those reads at the 20 ms mark and this case would pass
    // vacuously. Waiting until the route has ENQUEUED under this session's key
    // is the same observation with no clock in it.
    const capMs = 5_000;
    const started = Date.now();
    while (enqueued.length < 2) {
      if (Date.now() - started > capMs) throw new Error('the swap route never enqueued');
      await new Promise((r) => setTimeout(r, 1));
    }
    expect(enqueued).toEqual([ID, ID]);
    expect(order).toEqual(['held-start']);   // swap has NOT touched ccd yet

    release();
    await heldRun;
    const res = await swapPromise;

    expect(res.statusCode).toBe(200);
    expect(order).toEqual(['held-start', 'held-end', `swap ${ID} claude`]);
    await app.close();
  });
});

// Fix round 3 (task 14 follow-up, Important #1-#3): the LOCAL-MODE skew
// case, requested end to end by the plan owner — NEW server composition,
// OLD-shaped ccd, `CCRC_FLEET` left UNSET (the documented default,
// `deploy/ccrc.env.example:19`). Before this round, local mode built no
// `fleetState` at all, so `stopSurfaceSupported(undefined)` answered off
// `verbSupported`'s null-permits policy — the SAME hazard fix round 2
// closed for remote mode, unclosed here because local mode had no evidence
// to gate on. This describe block drives the REAL local-caps probe
// (`readLocalCcdCaps`, a genuine bounded `execFile` against a real
// executable file on disk — the exact call `index.ts`'s local branch
// makes) through the exact same route the PWA hits, with `CCRC_HOME` set
// and `CCRC_FLEET` never mentioned, so `loadConfig`'s own default
// (`config.ts:154`) is what selects local mode, not a test-only shortcut.
//
// The mechanism this closes was independently verified for real against
// `origin/main`'s actual pre-flag ccd binary (task-14-report.md, fix round
// 2): `cmd_stop <id> --surface pwa` there parses as a two-argument stop of
// a session literally named `<id>---surface`, exit 0, the real session
// left running with its unit enabled. That is what a `--surface` in the
// argv below would have risked; the assertion is that it is never there.
// Since path identity W1a the flag, when sent, LEADS the id (spec §2.4); the
// rule pinned here is unchanged: no evidence, no flag, in either position.
describe('local mode: the stop route with REAL local-caps evidence (fix round 3, task 14)', () => {
  const writeStubCcd = (dir: string, name: string, body: string): string => {
    mkdirSync(dir, { recursive: true });
    const p = path.join(dir, name);
    writeFileSync(p, `#!/bin/sh\n${body}\n`);
    chmodSync(p, 0o755);
    return p;
  };

  it('an old-shaped local ccd (no stop-surface) omits --surface, and the stop still succeeds honestly', async () => {
    const home = mkTmp('ccrc-local-skew-');
    seedRoster(home);
    seedDefault(home);
    const ccdBin = writeStubCcd(
      path.join(home, 'ccdbin'), 'ccd-old',
      'echo start\necho enable\necho ensure\necho stop\necho swap\nexit 0',
    );
    // The REAL probe, against the REAL file — sanity-checked before it
    // ever reaches the route, so a failure here points at the probe, not
    // the route's use of its result.
    const ccdVerbs = await readLocalCcdCaps(ccdBin);
    expect(ccdVerbs).toEqual(['start', 'enable', 'ensure', 'stop', 'swap']);

    const calls: string[][] = [];
    const run: Runner = async (cmd, args) => { calls.push([cmd, ...args]); return { ran: true as const, code: 0, stdout: '', stderr: '' }; };
    const cfg = loadConfig({ CCRC_HOME: home }); // CCRC_FLEET genuinely unset
    expect(cfg.fleetMode).toBe('local');
    // The rest of this composition mirrors index.ts's local branch: real
    // evidence carried in `fleetState`, exactly as the fix requires.
    const app = await buildServer({
      cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIO, queue: new KeyedQueue(), time: fakeTime().ports,
      fleetState: { connected: true, downSince: null, ccdVerbs, rosterFp: null, build: null },
    });
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/stop`, payload: {} });
    // The load-bearing assertion: 200 BECAUSE the argv sent is the bare
    // shape every ccd generation understands, not a 200 papering over an
    // argv an old ccd would have silently misparsed.
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    expect(calls).toEqual([[cfg.ccdBin, 'stop', 'claude9', 'Project-F']]);
    await app.close();
  });

  it('a new-shaped local ccd (advertises stop-surface) sends --surface pwa', async () => {
    const home = mkTmp('ccrc-local-skew-');
    seedRoster(home);
    seedDefault(home);
    const ccdBin = writeStubCcd(
      path.join(home, 'ccdbin'), 'ccd-new',
      'echo start\necho enable\necho ensure\necho stop\necho swap\necho stop-surface\nexit 0',
    );
    const ccdVerbs = await readLocalCcdCaps(ccdBin);
    expect(ccdVerbs).toContain('stop-surface');

    const calls: string[][] = [];
    const run: Runner = async (cmd, args) => { calls.push([cmd, ...args]); return { ran: true as const, code: 0, stdout: '', stderr: '' }; };
    const cfg = loadConfig({ CCRC_HOME: home });
    expect(cfg.fleetMode).toBe('local');
    const app = await buildServer({
      cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIO, queue: new KeyedQueue(), time: fakeTime().ports,
      fleetState: { connected: true, downSince: null, ccdVerbs, rosterFp: null, build: null },
    });
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/stop`, payload: {} });
    expect(res.statusCode).toBe(200);
    expect(calls).toEqual([[cfg.ccdBin, 'stop', '--surface', 'pwa', 'claude9', 'Project-F']]);
    await app.close();
  });

  it('a local ccd probe that fails (missing binary) also omits --surface — no evidence, not a lucky guess', async () => {
    const home = mkTmp('ccrc-local-skew-');
    seedRoster(home);
    seedDefault(home);
    const missingCcdBin = path.join(home, 'ccdbin', 'does-not-exist');
    const ccdVerbs = await readLocalCcdCaps(missingCcdBin);
    expect(ccdVerbs).toBeNull();

    const calls: string[][] = [];
    const run: Runner = async (cmd, args) => { calls.push([cmd, ...args]); return { ran: true as const, code: 0, stdout: '', stderr: '' }; };
    const cfg = loadConfig({ CCRC_HOME: home });
    const app = await buildServer({
      cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIO, queue: new KeyedQueue(), time: fakeTime().ports,
      fleetState: { connected: true, downSince: null, ccdVerbs, rosterFp: null, build: null },
    });
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/stop`, payload: {} });
    expect(res.statusCode).toBe(200);
    expect(calls).toEqual([[cfg.ccdBin, 'stop', 'claude9', 'Project-F']]);
    await app.close();
  });

  // Fix round 4 (task 14 follow-up, Important #1): boot must not block on
  // the local-caps read at all — mirrors `index.ts`'s exact composition
  // (seed `ccdVerbs: null`, kick off the read WITHOUT awaiting, mutate the
  // same object in place once it resolves) rather than the earlier
  // `await`-before-`deps` shape. A request handled BEFORE the real exec
  // resolves must see "not yet known" as no evidence — the same safe
  // default a genuinely-absent probe gives — and a request handled AFTER
  // must see the real answer.
  it('boot does not block on the local-caps read; a request racing it sees no-evidence, a later one sees the real answer', async () => {
    const home = mkTmp('ccrc-local-skew-');
    seedRoster(home);
    seedDefault(home);
    // Deliberately slow enough that the FIRST request below is certain to
    // land before this resolves, without making the test itself slow.
    const ccdBin = writeStubCcd(
      path.join(home, 'ccdbin'), 'ccd-slow',
      'sleep 0.15\necho start\necho stop\necho stop-surface\nexit 0',
    );
    const calls: string[][] = [];
    const run: Runner = async (cmd, args) => { calls.push([cmd, ...args]); return { ran: true as const, code: 0, stdout: '', stderr: '' }; };
    const cfg = loadConfig({ CCRC_HOME: home });

    // index.ts's exact shape: seed null, fire-and-forget the read, mutate
    // the SAME object in place once it resolves.
    const fleetState = { connected: true, downSince: null, ccdVerbs: null as string[] | null, rosterFp: null as string | null, build: null as BuildInfo | null };
    const capsPromise = readLocalCcdCaps(ccdBin).then((verbs) => {
      if (verbs !== null) fleetState.ccdVerbs = verbs;
    });

    const app = await buildServer({
      cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIO, queue: new KeyedQueue(), time: fakeTime().ports,
      fleetState,
    });

    // Racing the still-in-flight read: no evidence yet, so no --surface.
    const early = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/stop`, payload: {} });
    expect(early.statusCode).toBe(200);
    expect(calls).toEqual([[cfg.ccdBin, 'stop', 'claude9', 'Project-F']]);

    await capsPromise; // now it has genuinely resolved
    expect(fleetState.ccdVerbs).toContain('stop-surface');

    calls.length = 0;
    const late = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/stop`, payload: {} });
    expect(late.statusCode).toBe(200);
    expect(calls).toEqual([[cfg.ccdBin, 'stop', '--surface', 'pwa', 'claude9', 'Project-F']]);

    await app.close();
  });
});

describe('listProjects', () => {
  it('merges projects-root directories with registry workdirs, deduped by workdir', async () => {
    const root = mkTmp('ccrc-projects-');
    mkdirSync(path.join(root, 'alpha'));
    mkdirSync(path.join(root, 'mid-project'));
    mkdirSync(path.join(root, '.hidden'));               // dotfile — skipped
    writeFileSync(path.join(root, 'stray.txt'), 'x');    // plain file — skipped

    const { app, cfg, home } = await makeApp({ projectsRoot: root });
    // Duplicate of a projects-root dir (same workdir) + one workdir outside the root.
    seedSession(home, 'claude-mid-project', {
      wrapper: 'claude', project: 'mid-project', workdir: path.join(root, 'mid-project'),
      uuid: '2'.repeat(36), started: '1',
    });
    seedSession(home, 'claude-otherproj', {
      wrapper: 'claude', project: 'otherproj', workdir: '/data/projects/other-place',
      uuid: '3'.repeat(36), started: '1',
    });

    const direct = await listProjects(localIO, cfg);
    expect(direct.roots).toEqual([root]);
    expect(direct.projects).toEqual([
      { name: 'Project-F', workdir: '/data/projects/Project-F' },   // default seeded registry session
      { name: 'alpha', workdir: path.join(root, 'alpha') },
      { name: 'mid-project', workdir: path.join(root, 'mid-project') },         // present once despite registry duplicate
      { name: 'otherproj', workdir: '/data/projects/other-place' },
    ]);

    const res = await app.inject({ method: 'GET', url: '/api/projects' });
    expect(res.statusCode).toBe(200);
    // The route serves `listProjects`'s rows plus F3's readiness join AND the
    // pool join (account pools, wave 3). This app has no watcher, so every row
    // carries `readiness: null` — "this build measures readiness and has not
    // swept", which is deliberately NOT the same as the key being absent (a
    // build too old to carry it at all).
    //
    // `pool` and `placement` are asserted here rather than loosened away,
    // because the ROUTE gaining them while `listProjects` does not is the
    // split this case exists to hold: the `direct` half above still compares
    // BARE rows, and it would go on passing if the composition slid down into
    // the fleet read. No project is tagged in this fixture, so every row is
    // `{state:'untagged'}` and the forecast is the unconstrained one — which is
    // exactly what a box on the day this ships looks like.
    expect(res.json().roots).toEqual(direct.roots);
    expect(res.json().projects).toEqual(
      direct.projects.map((p) => ({
        ...p,
        readiness: null,
        pool: { state: 'untagged' },
        placement: { kind: 'projected', wrapper: 'claude', score: 0 },
        // Task 4 (board placement wave 1): this app has no watcher at all, so
        // `currentProjectRepos()` is never called — every row reads the
        // sweep-never-reached default, same reasoning as `readiness: null`
        // just above.
        repo: { state: 'unmeasured' },
      })));
    await app.close();
  });

  it('returns registry-only projects when the projects root is missing', async () => {
    const { app, cfg } = await makeApp({ projectsRoot: '/nope/does-not-exist' });
    const out = await listProjects(localIO, cfg);
    expect(out.roots).toEqual(['/nope/does-not-exist']);
    expect(out.projects).toEqual([{ name: 'Project-F', workdir: '/data/projects/Project-F' }]);
    await app.close();
  });

  it('a linked worktree cannot masquerade as a project — either door', async () => {
    const root = mkTmp('ccrc-projects-');
    // (a) a dir under the root whose `.git` is a FILE, not a directory — a
    // linked worktree (or submodule) pointer. Must be skipped.
    const linkedInRoot = path.join(root, 'linked');
    mkdirSync(linkedInRoot);
    writeFileSync(path.join(linkedInRoot, '.git'), 'gitdir: /elsewhere/.git/worktrees/linked\n');
    // (b) a plain dir with NO .git at all — a legitimate non-git project.
    // Must stay listed, not be swept up by the new probe.
    mkdirSync(path.join(root, 'plain'));

    // (c) a registry record whose workdir readdir-probes as a linked
    // worktree. Must be skipped by the union loop too.
    const linkedRegistryWorkdir = mkTmp('ccrc-linked-');
    writeFileSync(path.join(linkedRegistryWorkdir, '.git'), 'gitdir: /elsewhere/.git/worktrees/other\n');

    const { app, cfg, home } = await makeApp({ projectsRoot: root });
    // `makeApp` -> `seedDefault` seeds `ID` at the box's REAL
    // `/data/projects/Project-F`, which every other test can ignore because it
    // never readdirs that path. This test's whole point is that the union loop
    // NOW readdirs every registry workdir, so a real path outside the sandbox
    // would make the result depend on whatever this box's disk happens to hold
    // at that path rather than on the fixture — repointed at a plain fixture
    // directory (ordinary, `.git`-less, like case (b)) under the test's own
    // tmp root instead, via the same `seedSession` shape `seedDefault` uses,
    // so the expectation holds identically on every box and in CI.
    const defaultWorkdir = mkTmp('ccrc-project-f-');
    seedSession(home, ID, { workdir: defaultWorkdir });
    seedSession(home, 'claude-linked', {
      wrapper: 'claude', project: 'linked-registry', workdir: linkedRegistryWorkdir,
      uuid: '4'.repeat(36), started: '1',
    });
    // (d) a registry record whose workdir does not exist at all. readdir-null
    // is fail-open — it stays listed, same as before this probe existed.
    seedSession(home, 'claude-gone', {
      wrapper: 'claude', project: 'gone', workdir: path.join(root, 'does-not-exist'),
      uuid: '5'.repeat(36), started: '1',
    });

    const out = await listProjects(localIO, cfg);
    expect(out.projects).toEqual([
      { name: 'Project-F', workdir: defaultWorkdir },                // default seeded registry session — fixture, not the box's real path
      { name: 'gone', workdir: path.join(root, 'does-not-exist') },  // missing workdir — stays listed
      { name: 'plain', workdir: path.join(root, 'plain') },
    ]);

    await app.close();
  });
});

// The composition-root factory task 13S introduced: it is the ONLY thing that
// turns a raw `Runner` into the single `Deps.runCcd` capability, so every route
// above reaches ccd through it. Covered directly because nothing else can see
// its three decisions apart — which binary it names, how it maps an exit code,
// and whether a failure still carries the output the 502 body quotes.
describe('ccdRunner — the one ccd capability Deps carries', () => {
  const spy = (result: { ran: true, code: number; stdout: string; stderr: string }) => {
    const calls: string[][] = [];
    const run: Runner = async (cmd, args) => { calls.push([cmd, ...args]); return result; };
    return { run, calls };
  };
  const ccdRunnerHome = mkTmp('ccrc-');
  seedRoster(ccdRunnerHome);
  const cfg = loadConfig({ CCRC_HOME: ccdRunnerHome });

  it('names cfg.ccdBin and passes the argv tokens through verbatim', async () => {
    const { run, calls } = spy({ ran: true as const, code: 0, stdout: '', stderr: '' });
    await ccdRunner(run, cfg)(CCD_ARGV.wsReap('a'.repeat(64), ID));
    expect(calls).toEqual([[cfg.ccdBin, 'ws-reap', '--expect', 'a'.repeat(64), '--session', ID]]);
  });

  it('ok is exit code 0 and nothing else', async () => {
    const zero = spy({ ran: true as const, code: 0, stdout: '', stderr: '' });
    const one = spy({ ran: true as const, code: 1, stdout: '', stderr: '' });
    const other = spy({ ran: true as const, code: 127, stdout: '', stderr: '' });
    expect((await ccdRunner(zero.run, cfg)(CCD_ARGV.ensure(ID))).ok).toBe(true);
    expect((await ccdRunner(one.run, cfg)(CCD_ARGV.ensure(ID))).ok).toBe(false);
    expect((await ccdRunner(other.run, cfg)(CCD_ARGV.ensure(ID))).ok).toBe(false);
  });

  it('passes stdout and stderr through untouched on success', async () => {
    const { run } = spy({ ran: true as const, code: 0, stdout: 'out\n', stderr: 'warn\n' });
    expect(await ccdRunner(run, cfg)(CCD_ARGV.wsAudit(ID)))
      // The kill fields are not decoration: both are REQUIRED on `CcdResult`
      // (§1.4/§1.7), and this runner reported NEITHER — so both read as the
      // token, never as `false`/`null`, which would claim a measurement.
      .toEqual({ ran: true, ok: true, stdout: 'out\n', stderr: 'warn\n',
                 killed: UNMEASURED, signal: UNMEASURED, exitCode: 0 });
  });

  it('a FAILURE still carries stdout and stderr — the 502 body quotes stderr', async () => {
    const { run } = spy({ ran: true as const, code: 1, stdout: 'partial\n', stderr: 'boom\n' });
    expect(await ccdRunner(run, cfg)(CCD_ARGV.wsArchive(ID, null)))
      .toEqual({ ran: true, ok: false, stdout: 'partial\n', stderr: 'boom\n',
                 killed: UNMEASURED, signal: UNMEASURED, exitCode: 1 });
  });
});

describe('§1.4/§1.7 — CcdResult stops dropping the kill one hop later', () => {
  const cfg = { ccdBin: '/home/u/.local/bin/ccd' } as unknown as CcrcConfig;

  it('threads `killed` off the runner', async () => {
    const killedRun: Runner = async () => ({ ran: true as const, code: 1, stdout: '', stderr: '', killed: true, signal: 'SIGTERM' });
    expect(await ccd(killedRun, cfg, CCD_ARGV.wsAdd('demo'))).toEqual({
      ran: true as const, ok: false, stdout: '', stderr: '', killed: true, signal: 'SIGTERM', exitCode: 1,
    });
  });

  it('reads an absent half as UNMEASURED — NOT as false, which is a different fact', async () => {
    // §1.7 corrected the direction this hop used to be wrong in. It collapsed an
    // absent optional to `false`, telling every downstream caller "this child was
    // not killed" when the truth was "nobody measured whether it was". The
    // adoption gate treats those two differently on purpose.
    const plainRun: Runner = async () => ({ ran: true as const, code: 1, stdout: '', stderr: 'refused' });
    expect(await ccd(plainRun, cfg, CCD_ARGV.wsAdd('demo'))).toEqual({
      ran: true as const, ok: false, stdout: '', stderr: 'refused', killed: UNMEASURED, signal: UNMEASURED, exitCode: 1,
    });
  });

  it('ccd carries the exit code on the ran arm, 0 and 2 alike, and never on the not-ran arm', async () => {
    for (const code of [0, 2]) {
      const res = await ccd(async () => ({ ran: true as const, code, stdout: '', stderr: '' }), cfg, CCD_ARGV.wsAdd('demo'));
      expect(res.ran).toBe(true);
      expect((res as { exitCode?: number }).exitCode).toBe(code);
    }
    const nr = await ccd(async () => ({ ran: false as const, code: 2, stdout: '', stderr: 'x', reason: 'transport' as const, detail: 'x' }), cfg, CCD_ARGV.wsAdd('demo'));
    expect(nr.ran).toBe(false);
    expect('exitCode' in nr).toBe(false);
  });

  it('keeps a MEASURED false and a MEASURED null — only absence becomes the token', async () => {
    const measured: Runner = async () => ({ ran: true as const, code: 1, stdout: '', stderr: 'die', killed: false, signal: null });
    expect(await ccd(measured, cfg, CCD_ARGV.wsAdd('demo'))).toEqual({
      ran: true as const, ok: false, stdout: '', stderr: 'die', killed: false, signal: null, exitCode: 1,
    });
  });
});

describe('§1.7 — cutShort: one reader for both halves, three answers, one adopts', () => {
  const r = (killed: CcdResult['killed'], signal: CcdResult['signal']): CcdResult =>
    ({ ran: true as const, ok: false, stdout: '', stderr: '', killed, signal });

  it('true when the runner killed the child at its own deadline', () => {
    expect(cutShort(r(true, 'SIGTERM'))).toBe(true);
    // Even with the signal half missing — one half saying yes is enough.
    expect(cutShort(r(true, UNMEASURED))).toBe(true);
  });

  it('true on an EXTERNAL kill, where `killed` is false and the SIGNAL is the only evidence', () => {
    // node sets `killed` only for a kill IT issued. An operator `kill`, an OOM
    // reaper or systemd stopping the unit mid-`ws-add` lands exactly here, and
    // reading `killed` alone filed it under "ccd refused".
    expect(cutShort(r(false, 'SIGKILL'))).toBe(true);
  });

  it('false only when the half that can see an EXTERNAL kill was measured and said no', () => {
    expect(cutShort(r(false, null))).toBe(false);
    // The mirror shape, and it is sound on its own: the runner's own deadline
    // kill sends SIGTERM, so a MEASURED `signal: null` rules out both kinds of
    // kill whatever `killed` says.
    expect(cutShort(r(UNMEASURED, null))).toBe(false);
  });

  it('UNMEASURED when the SIGNAL half was not measured — `killed: false` cannot answer for it', () => {
    expect(cutShort(r(UNMEASURED, UNMEASURED))).toBe(UNMEASURED);
    // `killed: false` proves only that node did not kill this child at its own
    // deadline. The external kill — operator, OOM reaper, systemd stopping the
    // unit mid-`ws-add` — is visible ONLY in `signal`, which is the half §1.7
    // exists to add, so answering `false` here claimed a measurement nobody
    // made for precisely that half. Latent, not live: every producer in the
    // tree sends both halves or neither, but `asExecResult` spreads them
    // independently, so a peer frame carrying one alone lands right here.
    expect(cutShort(r(false, UNMEASURED))).toBe(UNMEASURED);
  });

  it('never mistakes the TOKEN for a signal name — it is a string, and that is the trap', () => {
    // The regression this pins: `typeof signal === 'string'` is TRUE for
    // `UNMEASURED`, so the value that exists to mean "nobody looked" read as the
    // strongest evidence there is and adopted a workspace on a dropped socket.
    expect(cutShort(r(UNMEASURED, UNMEASURED))).not.toBe(true);
    expect(cutShort(r(false, UNMEASURED))).not.toBe(true);
    expect(cutShort(r(true, UNMEASURED))).not.toBe(UNMEASURED);
  });
});

describe('wave 6 — the dec flags are sent only to a ccd that says it parses them', () => {
  // Workspace lifecycle §5.2: the one Archive sends `ws-archive` for a WORKSPACE (a main checkout is stopped instead)
  // and measures the pane first, through the same runner — so the default session is made a workspace with a real
  // worktree here, and only ccd's own calls are compared.
  const asWorkspace = (home: string): void => {
    const worktree = path.join(home, 'worktrees', 'mek');
    mkdirSync(worktree, { recursive: true });
    writeFileSync(path.join(home, '.cc-sessions', `${ID}.workspace`), 'mek');
    writeFileSync(path.join(home, '.cc-sessions', `${ID}.workdir`), worktree);
  };
  const ccdCalls = (calls: string[][], bin: string): string[][] => calls.filter((c) => c[0] === bin);
  // THE HEADLINE CASE. An old ccd meets `--surface pwa` inside
  // `cmd_ws_archive`'s exact-arity guard; on the paths where it does not die,
  // `runCcdOr502` renders exit 0 as `200 {ok:true}` for a call that recorded
  // nothing. Guessing wrong here costs a SILENT SUCCESS, which is why
  // `capSupported` refuses on no evidence.
  it('an OLD ccd (no actor-flags-v1) receives the bare argv, byte for byte', async () => {
    const { app, calls, cfg, home } = await makeApp({ ccdVerbs: ['ws-archive', 'ws-restore', 'ws-hold', 'ws-release'] });
    asWorkspace(home);
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/archive`, payload: {} });
    expect(res.statusCode).toBe(200);
    expect(ccdCalls(calls, cfg.ccdBin)).toEqual([[cfg.ccdBin, 'ws-archive', '--session', ID]]);
    await app.close();
  });

  it('NO EVIDENCE AT ALL is treated as an old ccd, never as a new one', async () => {
    const { app, calls, cfg, home } = await makeApp({ ccdVerbs: null });
    asWorkspace(home);
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/archive`, payload: {} });
    expect(res.statusCode).toBe(200);
    expect(ccdCalls(calls, cfg.ccdBin)).toEqual([[cfg.ccdBin, 'ws-archive', '--session', ID]]);
    await app.close();
  });

  it('a NEW ccd receives --surface pwa and the device actor', async () => {
    const { app, calls, cfg, home } = await makeApp({ ccdVerbs: ['ws-archive', 'actor-flags-v1'] });
    asWorkspace(home);
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${ID}/archive`, payload: {} });
    expect(res.statusCode).toBe(200);
    // The gate is DARK in this harness (`CCRC_AUTH` unset), so `secretNow()` is
    // SECRET_UNREAD, `sessionVerdict` refuses at the `kind !== 'ok'` arm, and
    // its `device` is null — the record says `unmeasured` rather than naming a
    // browser nobody saw.
    expect(ccdCalls(calls, cfg.ccdBin)).toEqual([[cfg.ccdBin, 'ws-archive', '--session', ID,
                            '--surface', 'pwa', '--actor', 'unmeasured']]);
    await app.close();
  });

  it('hold keeps its own --reason first, and never grows a second one', async () => {
    const { app, calls, cfg } = await makeApp({ ccdVerbs: ['ws-hold', 'actor-flags-v1'] });
    const res = await app.inject({
      method: 'POST', url: `/api/sessions/${ID}/hold`, payload: { reason: 'program:x wave:1/4' },
    });
    expect(res.statusCode).toBe(200);
    expect(calls).toEqual([[cfg.ccdBin, 'ws-hold', '--session', ID, '--reason', 'program:x wave:1/4',
                            '--surface', 'pwa', '--actor', 'unmeasured']]);
    expect(calls[0]!.filter((t) => t === '--reason')).toHaveLength(1);
    await app.close();
  });

  it('restore and release send the same pair', async () => {
    const { app, calls, cfg } = await makeApp({ ccdVerbs: ['ws-restore', 'ws-release', 'actor-flags-v1'] });
    await app.inject({ method: 'POST', url: `/api/sessions/${ID}/restore`, payload: {} });
    await app.inject({ method: 'POST', url: `/api/sessions/${ID}/release`, payload: {} });
    expect(calls).toEqual([
      [cfg.ccdBin, 'ws-restore', '--session', ID, '--surface', 'pwa', '--actor', 'unmeasured'],
      [cfg.ccdBin, 'ws-release', '--session', ID, '--surface', 'pwa', '--actor', 'unmeasured'],
    ]);
    await app.close();
  });
});

// program-leverage wave 3 (F3): the per-project program-ready readiness rides
// `GET /api/projects` — the one read that already enumerates projects
// INCLUDING those that have never had a run, which is the case the feature
// exists for. See the wave plan's "The seam" section for why neither candidate
// the spec named could carry it.
describe('GET /api/projects — the program-ready readiness', () => {
  const SWEPT: FleetReadiness = {
    worker: 'present', coordinator: 'present',
    boxToken: 'configured', coordDb: 'available', at: 1_785_300_000_000,
  };

  it('carries a per-project readiness once the watcher has swept', async () => {
    const { app } = await makeApp({
      readiness: SWEPT,
      // Item 15 (fix wave B): a stub missing `accountPoolEdges` entirely
      // makes `readAccountPoolEdges()`'s try/catch swallow a `TypeError`
      // instead of the `DatabaseSync`-shaped hazard it exists to catch — this
      // test then quietly measures the DEGRADED path, not the ledger-floor
      // behaviour its name claims. `projects-route-placement.test.ts`'s "a
      // throwing accountPoolEdges() degrades placement to declared-only"
      // already covers that hazard on purpose; this stub just needs to work.
      coord: { ledgerFloor: () => ({ floor: 1, evidence: 'x', updatedAt: 1 }), accountPoolEdges: () => new Map() },
    });
    const res = await app.inject({ method: 'GET', url: '/api/projects' });
    expect(res.statusCode).toBe(200);
    expect(res.json().projects[0].readiness).toEqual({
      worker: 'present', coordinator: 'present', floor: 'seeded',
      boxToken: 'configured', coordDb: 'available', verdict: 'ready',
      at: 1_785_300_000_000,
    });
    await app.close();
  });

  it('a project that has never had a run still gets an answer', async () => {
    // THE CASE THE FEATURE EXISTS FOR. `CoordStore.runs()` joins `programs`,
    // so a runs-shaped seam has no row at all here; this one does.
    const { app } = await makeApp({
      readiness: SWEPT, coord: { ledgerFloor: () => null, accountPoolEdges: () => new Map() },
    });
    const row = (await app.inject({ method: 'GET', url: '/api/projects' })).json().projects[0];
    expect(row.readiness.floor).toBe('not-seeded');
    expect(row.readiness.verdict).toBe('blocked');
    await app.close();
  });

  it('carries readiness: null — not an absent key — before the first sweep', async () => {
    const { app } = await makeApp({ unswept: true });
    const row = (await app.inject({ method: 'GET', url: '/api/projects' })).json().projects[0];
    expect(row).toHaveProperty('readiness');
    expect(row.readiness).toBeNull();
    await app.close();
  });

  it('a floor read that THROWS is unmeasurable for that project, and the request still answers', async () => {
    // `CoordStore.ledgerFloor` has no result type: a sick store throws. That
    // must not become a 500, and it must NOT become `not-seeded` — which
    // would send an operator to seed a floor that may already exist.
    const { app } = await makeApp({
      readiness: SWEPT,
      coord: { ledgerFloor: () => { throw new Error('SQLITE_BUSY'); }, accountPoolEdges: () => new Map() },
    });
    const res = await app.inject({ method: 'GET', url: '/api/projects' });
    expect(res.statusCode).toBe(200);
    expect(res.json().projects[0].readiness.floor).toBe('unmeasurable');
    expect(res.json().projects[0].readiness.verdict).toBe('unknown');
    await app.close();
  });

  it('one project throwing does not blank the others', async () => {
    const root = mkTmp('ccrc-projects-readiness-');
    mkdirSync(path.join(root, 'alpha'));
    mkdirSync(path.join(root, 'beta'));
    const { app } = await makeApp({
      projectsRoot: root,
      readiness: SWEPT,
      coord: {
        ledgerFloor: (project: string) => {
          if (project === 'alpha') throw new Error('SQLITE_BUSY');
          return { floor: 1, evidence: 'x', updatedAt: 1 };
        },
        accountPoolEdges: () => new Map(),
      },
    });
    const rows = (await app.inject({ method: 'GET', url: '/api/projects' })).json().projects;
    const byName = Object.fromEntries(
      rows.map((r: { name: string; readiness: { floor: string } }) => [r.name, r.readiness.floor]));
    expect(byName.alpha).toBe('unmeasurable');
    expect(byName.beta).toBe('seeded');
    await app.close();
  });

  it('no coordination store makes every project FLOOR unmeasurable, not not-seeded', async () => {
    // The `coordDb` arm is the SWEEP's answer, not this route's; what the
    // route owns here is the floor, and with no store it did not measure one.
    const { app } = await makeApp({ readiness: SWEPT });
    const row = (await app.inject({ method: 'GET', url: '/api/projects' })).json().projects[0];
    expect(row.readiness.floor).toBe('unmeasurable');
    expect(row.readiness.verdict).toBe('unknown');
    await app.close();
  });

  it('listProjects itself still returns rows with NO readiness key — the route composes it', async () => {
    // `listProjects` is the fleet read; readiness is the route's join. Keeping
    // them apart is what lets the route answer at all while the watcher is
    // unswept, and it keeps the fleet read testable without a watcher.
    const { cfg, app } = await makeApp();
    const out = await listProjects(localIO, cfg);
    expect(out.projects.length).toBeGreaterThan(0);
    expect(out.projects.every((p) => !('readiness' in p))).toBe(true);
    await app.close();
  });

  it('composes pool and placement on the UNSWEPT arm too — both arms, or the chip flickers', async () => {
    // The route has two returns (`fleet === undefined` and the composed one)
    // and they are the same row. A composition on one arm only would make the
    // chip appear the moment the first readiness sweep landed and not before.
    const { app } = await makeApp({ unswept: true });
    const row = (await app.inject({ method: 'GET', url: '/api/projects' })).json().projects[0];
    expect(row.readiness).toBeNull();
    expect(row.pool).toEqual({ state: 'untagged' });
    expect(row.placement.kind).toBe('projected');
    await app.close();
  });

  it('listProjects itself still returns rows with NO pool and NO placement key — the route composes them', async () => {
    // Same split as `readiness` above it: `listProjects` is the fleet read and
    // the pool is policy. Keeping them apart is what lets the fleet read stay
    // testable with no registry policy on disk at all.
    // BOTH ROW SOURCES, because `listProjects` builds rows in two places — the
    // projects-root walk and the registry-workdir union — and a bare
    // `makeApp()` points at a root that does not exist, so only the second one
    // runs. Measured: with just that arm, a `pool` key added to the FIRST
    // `byWorkdir.set` leaves this case green and only the merge case above
    // catches it. A case that names the whole function has to reach both.
    const root = mkTmp('ccrc-projects-nopool-');
    mkdirSync(path.join(root, 'alpha'));
    const { cfg, app } = await makeApp({ projectsRoot: root });
    const out = await listProjects(localIO, cfg);
    expect(out.projects.map((p) => p.name), 'both row sources are represented')
      .toEqual(expect.arrayContaining(['alpha', 'Project-F']));
    expect(out.projects.every((p) => !('pool' in p) && !('placement' in p))).toBe(true);
    await app.close();
  });
});

describe('shared/lifecycle.ts — the policy §4(a) manifest', () => {
  // Its L0 ring is held by server/test/rings/shared-imports.test.ts (D-6045).
  // Graph revision 2 GR8 (D-7354; spec §10): the six repository-store classes replace the per-tree ones, whose paths
  // nothing writes any more. Counted exit: graph classes 5 -> 6.
  it('declares the six graphify classes of spec §10, and none of the four retired ones', () => {
    const graph = LIFECYCLE.filter((c) => c.name.startsWith('graph-') || c.name.endsWith('-graph-store'));
    // The root is pinned too, so each declaration is held to the layout ccd-graph-sweep writes (the checkout sits
    // under <key>/checkout/, D-7664).
    expect(graph.map((c) => [c.name, c.pattern, c.root])).toEqual([
      ['graph-repo-build', 'E', '<store>/<repo-key>/builds/'],
      ['graph-repo-checkout', 'O', '<store>/<repo-key>/checkout/<repo-name>/'],
      ['graph-repo-memory', 'O', '<store>/<repo-key>/memory/'],
      ['graph-staging', 'E', '<store>/<repo-key>/staging/'],
      ['graph-tree-link', 'W', '<tree>/graphify-out (a symlink to <store>/<repo-key>/current)'],
      ['graph-sweep-census', 'R', '~/.ccrc/graph-sweep.json'],
    ]);
    for (const c of graph) {
      expect(c.collector, `${c.name} is collected`).toBeTruthy();
      expect(c.ruling, `${c.name} needs no ruling`).toBeNull();
    }
    const names = LIFECYCLE.map((c) => c.name);
    for (const n of ['workspace-graph-store', 'project-graph-store', 'graph-corpus-filter', 'graph-build-lock']) {
      expect(names, `${n} is retired`).not.toContain(n);
    }
  });
  it('every collector-less class carries a non-empty operator ruling', () => {
    for (const c of LIFECYCLE.filter((c) => c.collector === null)) {
      expect(c.ruling, `${c.name} needs a ruling`).toBeTruthy();
    }
  });
  it('declares the orphan-worktree classes as W rows whose collector is the orphan-tree lane (D-6631)', () => {
    for (const n of ['ccd-orphan-worktrees', 'agent-worktrees']) {
      const c = LIFECYCLE.find((x) => x.name === n);
      expect(c, `shared/lifecycle.ts declares no ${n} class`).toBeTruthy();
      expect(c!.pattern).toBe('W');
      expect(c!.collector, `${n} names no collector`).toContain('orphan-tree lane');
      expect(c!.ruling).toBeNull();
    }
    expect(LIFECYCLE.find((x) => x.name === 'agent-worktrees')!.root).toContain('.superpowers/worktrees');
    expect(LIFECYCLE.find((x) => x.name === 'agent-worktrees')!.collector, 'branches of these trees are left').toContain('branches are left');
  });
  it('declares the Claude Code temp dir as a session-bound class collected by ccd-tmp-sweep', () => {
    // Policy row #9 named /tmp/claude-<uid> "a root we declare to agents in
    // their own system prompt and then never collect"; it reached 138G on the
    // fleet host before it had a collector.
    const c = LIFECYCLE.find((x) => x.name === 'claude-tmp-session-dirs');
    expect(c, 'shared/lifecycle.ts declares no claude-tmp-session-dirs class').toBeTruthy();
    expect(c!.pattern).toBe('S');
    expect(c!.collector).toContain('ccd-tmp-sweep');
    expect(c!.root).toContain('claude-<uid>');
  });
  it('claude-tmp-session-dirs names the live arm, the quarantine and the size budget as its collector\'s second half (DR-8, D-6620)', () => {
    const c = LIFECYCLE.find((x) => x.name === 'claude-tmp-session-dirs')!;
    expect(c.collector).toContain('live arm');
    expect(c.collector).toContain('.ccd-tmp-quarantine');
    expect(c.collector).toContain('tmp-sweep-live-arm');
    expect(c.bound).toContain('size budget');
    expect(c.bound).toContain('20');
    expect(c.root).toContain('.cc-tmp/<id>/claude-<uid>');
  });
  it('declares the tmp-sweep census as a rolling class the sweep alone writes (DR-8, D-6620)', () => {
    const c = LIFECYCLE.find((x) => x.name === 'tmp-sweep-census');
    expect(c, 'shared/lifecycle.ts declares no tmp-sweep-census class').toBeTruthy();
    expect(c!.pattern).toBe('R');
    expect(c!.root).toBe('~/.ccrc/tmp-sweep.json');
    expect(c!.creators).toEqual(['ccd-tmp-sweep']);
    expect(c!.collector).toContain('ccd-tmp-sweep');
    expect(c!.collector).toContain('1,000');
  });
  it('declares a child\'s temp root ~/.cc-tmp/<id>, session-bound and collected by the reclaim tail and ws-collect (D-5888, #298)', () => {
    // The policy's ruling 4 first described this root: a `--child` workspace spawns with TMPDIR at
    // `$HOME/.cc-tmp/<id>` (`_child_tmpdir`), the reclaim tail removes it (`_ws_tmproot_remove`), and
    // `ws-collect` takes one that outlived its row. Only the per-id leaf is declared: loose top-level
    // entries in `~/.cc-tmp` are `cc-tmp-loose-entries`' (D-6627, which reverses D-5888), and this row must not claim them.
    const c = LIFECYCLE.find((x) => x.name === 'child-tmp-roots');
    expect(c, 'shared/lifecycle.ts declares no child-tmp-roots class').toBeTruthy();
    expect(c!.pattern).toBe('S');
    expect(c!.root, 'both spellings: the flat root a row made before incarnations keeps, and `<id>+<inc>` (spec 2026-12-02 §5)')
      .toBe('~/.cc-tmp/<id>/ or ~/.cc-tmp/<id>+<inc>/');
    expect(c!.creators.join(' ')).toContain('_child_tmpdir');
    expect(c!.collector).toContain('_ws_tmproot_remove');
    expect(c!.collector).toContain('ws-collect');
    expect(c!.bound).toContain('child');
    expect(c!.ruling).toBeNull();
  });
  it('declares the loose entries of ~/.cc-tmp as their own session-bound class, collected by the ws-collect loose arm (D-6627, reversing D-5888)', () => {
    const c = LIFECYCLE.find((x) => x.name === 'cc-tmp-loose-entries');
    expect(c, 'shared/lifecycle.ts declares no cc-tmp-loose-entries class').toBeTruthy();
    expect(c!.pattern).toBe('S');
    expect(c!.root).toBe('~/.cc-tmp/<name>');
    expect(c!.collector).toContain('ws-collect loose arm');
    expect(c!.bound).toContain('48 hours');
    expect(c!.ruling).toBeNull();
    // The two rows split ~/.cc-tmp between them: the per-id leaf is the child row's, a loose name this row's.
    expect(LIFECYCLE.filter((x) => x.root.startsWith('~/.cc-tmp/')).map((x) => x.name).sort())
      .toEqual(['cc-tmp-loose-entries', 'child-tmp-roots']);
  });
  it('declares a child workspace itself, a workspace class the stale arm collects at seven idle days (D-6639)', () => {
    const c = LIFECYCLE.find((x) => x.name === 'child-workspaces');
    expect(c, 'shared/lifecycle.ts declares no child-workspaces class').toBeTruthy();
    expect(c!.pattern).toBe('W');
    expect(c!.collector).toContain('ws-reclaim');
    expect(c!.collector).toContain('stale arm at 7 idle days');
    expect(c!.collector).toContain('ws-expire');
    expect(c!.bound).toContain('7 idle days');
    expect(c!.bound).toContain('never while it coordinated');
    expect(c!.ruling).toBeNull();
  });
  // D-8612 (consolidation spec C4: "the manifest's workspace row points at the table"): the child-workspaces row names
  // the table that holds its collectors' refusal edges. L0 imports nothing, so the row names it as text; this pins the
  // text to the real export, and the export to edges of both verbs the row's collector runs.
  it('the child-workspaces row names WORKSPACE_TRANSITIONS, the table of its collectors\' refusal edges (D-8612)', () => {
    const c = LIFECYCLE.find((x) => x.name === 'child-workspaces');
    expect(c!.collector).toContain('refusal edges: WORKSPACE_TRANSITIONS (shared/workspaceTransitions.ts)');
    const verbs = new Set(WORKSPACE_TRANSITIONS.map((t) => t.verb));
    for (const v of ['reclaim', 'expire'] as const) {
      expect(c!.collector, v).toContain(`ws-${v}`);
      expect(verbs.has(v), `WORKSPACE_TRANSITIONS has no ${v} edge`).toBe(true);
    }
    const src = readFileSync(path.join(REPO_ROOT, 'shared/lifecycle.ts'), 'utf8');
    expect(src, 'the L0 manifest imports nothing').not.toMatch(/^\s*import\b|\bimport\s*\(|\brequire\s*\(/m);
  });
  // CHARACTERIZATION (D-7278; green on `main` before the deps-shed arm): the manifest's classes, in order, and the
  // policy's containment row for `node_modules` — it has no class of its own and "dies with" its workspace.
  it('characterization: the manifest\'s classes, and no class of its own for a workspace\'s node_modules (D-7278)', () => {
    expect(LIFECYCLE.map((c) => c.name)).toEqual([
      'graph-repo-build', 'graph-repo-checkout', 'graph-repo-memory', 'graph-staging', 'graph-tree-link', 'graph-sweep-census',
      'claude-tmp-session-dirs', 'tmp-sweep-census', 'child-tmp-roots', 'ccd-orphan-worktrees', 'agent-worktrees',
      'cc-tmp-loose-entries', 'child-workspaces', 'workspace-dependency-dirs', 'scope-sweep-verdicts', 'project-pool-tag', 'history-store',
      'history-migration-snapshot', 'history-store-id', 'history-spool', 'history-journal', 'history-switches',
      'history-backups', 'history-export', 'history-scope-markers', 'history-card-files', 'history-steer-files', 'history-replay-out',
      'history-quiz-single-out',
      // Run 3212: the weekly unattended replay quiz's own record.
      'quiz-unattended', 'history-recall-off', 'server-test-run-dirs', 'archived-workspaces',
      // Test box TB11 (D-7413): the fleet host's four test box classes.
      'testbox-token', 'testbox-push-key',
      // Test box connect (D-8166): the files `ccrc testbox-admin` owns.
      'testbox-admin-key', 'testbox-known-hosts', 'testbox-overlay', 'testbox-admin-state', 'testbox-box-settings',
      'testbox-rows', 'testbox-parity', 'testbox-admin-lock', 'testbox-admin-log',
      'testbox-times', 'testbox-runs-log',
      // D-7857: the carry dedupe sweep's record.
      'carry-dedupe-record',
    ]);
    // D-7278 (the intended change): the one class the ruling took out of containment.
    expect(LIFECYCLE.filter((c) => c.root.includes('node_modules')).map((c) => c.name)).toEqual(['workspace-dependency-dirs']);
    const policy = readFileSync(path.join(REPO_ROOT, 'docs/superpowers/specs/2026-08-11-artifact-lifecycle-policy.md'), 'utf8');
    const row2 = policy.split('\n').find((l) => l.startsWith('| 2 | `node_modules` inside a workspace'));
    expect(row2, 'the policy\'s inventory row 2').toBeTruthy();
    expect(row2).toContain('| dies with #1; in a SLEEPING worker');
  });
  it('declares the fleet host\'s test box files: the operator\'s token and push key, the durations file and the runs log (D-7413, D-7445)', () => {
    const by = (n: string) => LIFECYCLE.find((x) => x.name === n);
    for (const [n, root] of [['testbox-token', '~/.ccrc/testbox.token'], ['testbox-push-key', '~/.ccrc/testbox-push.key']] as const) {
      const c = by(n);
      expect(c, `shared/lifecycle.ts declares no ${n} class`).toBeTruthy();
      expect(c!.root.startsWith(root), `${n}'s root`).toBe(true);
      // D-8166: the connect verb writes and collects both (testbox-lifecycle-rows.test.ts holds the words).
      expect([c!.pattern, c!.ruling]).toEqual(['O', null]);
      expect(c!.collector).toContain('ccrc testbox-admin disconnect');
    }
    const times = by('testbox-times');
    expect(times, 'shared/lifecycle.ts declares no testbox-times class').toBeTruthy();
    expect(times!.root).toContain('CCRC_TESTBOX_TIMES');
    expect([times!.pattern, times!.creators[0]]).toEqual(['R', 'ccd-testbox-times (the daily timer)']);
    expect(times!.collector).toContain('a failed pass keeps the previous file');
    const runs = by('testbox-runs-log');
    expect(runs, 'shared/lifecycle.ts declares no testbox-runs-log class').toBeTruthy();
    expect([runs!.root, runs!.pattern]).toEqual(['$REG/testbox-runs/<UTC date>.log', 'R']);
    expect(runs!.creators).toEqual(['ccd/ccrc-test (the wrapper, the runs log\'s one writer, D-7445)']);
    expect(runs!.collector).toContain('ccd/ccrc-test');
    expect(runs!.bound).toContain('two day files');
    // The bound is the wrapper's own: its removal keeps a day file only from yesterday on.
    const wrapper = readFileSync(path.join(REPO_ROOT, 'ccd', 'ccrc-test'), 'utf8');
    expect(wrapper).toContain('if [[ "$day" < "$yday" ]]; then rm -f -- "$old"; fi');
  });
  it('declares a sleeping session\'s ignored dependency directories, the one class the deps-shed arm collects (D-7278)', () => {
    const c = LIFECYCLE.find((x) => x.name === 'workspace-dependency-dirs');
    expect(c, 'shared/lifecycle.ts declares no workspace-dependency-dirs class').toBeTruthy();
    expect(c!.pattern).toBe('W');
    expect(c!.root).toContain('node_modules');
    expect(c!.collector).toContain('ws-shed-deps');
    expect(c!.collector).toContain('its live switch in shared/switches.ts');
    expect(c!.bound).toContain('CCRC_DEPS_SHED_AFTER_HOURS');
    expect(c!.ruling).toBeNull();
  });
  it('declares the pane-scope sweep\'s verdict record, a rolling class its own writer rewrites', () => {
    // Session-continuity wave 4: `ccd-scope-sweep` keeps one record in the
    // runtime dir, and `ccrc doctor` reads it. An unassigned artifact class is a
    // defect (policy §1.2), so it is declared the day it ships.
    const c = LIFECYCLE.find((x) => x.name === 'scope-sweep-verdicts');
    expect(c, 'shared/lifecycle.ts declares no scope-sweep-verdicts class').toBeTruthy();
    expect(c!.pattern).toBe('R');
    expect(c!.creators).toEqual(['ccd-scope-sweep']);
    expect(c!.root).toBe('$XDG_RUNTIME_DIR/ccd-scope-sweep.state');
  });
  it('declares project-pool-tag, and it is a collector-less class with an operator ruling', () => {
    // `docs/superpowers/specs/2026-08-11-artifact-lifecycle-policy.md` §1.2
    // makes an unassigned artifact class a defect, and this one has NO
    // COLLECTOR by design: a project's pool tag outlives every one of its
    // workspaces — `_reg_purge`, `ws-rm`, `ws-reap`, `ws-gc`, `ws-archive`,
    // `ws-restore` and `forget` all glob `$REG/<id>.*` and none of them can
    // see a dotless directory. Nothing sweeps operator intent; the operator
    // clears it, and `ccrc doctor` says when it has gone inert.
    //
    // The three per-id fields the pool design also adds (`.stranded`,
    // `.strandnotify`, `.crosspool`, wave 2b) need no entry of their own: they
    // are registry fields under the one-dot rule and purge with the row, like
    // `swapblocked` and `lastswap`.
    const c = LIFECYCLE.find((x) => x.name === 'project-pool-tag');
    expect(c, 'shared/lifecycle.ts declares no project-pool-tag class').toBeTruthy();
    expect(c!.pattern).toBe('O');
    expect(c!.collector).toBeNull();
    expect(c!.ruling).toContain('ccd project-pool');
    expect(c!.ruling).toContain('pools-stale');
    expect(c!.root).toContain('pools/');
  });

  // ── ccrc history (spec 2026-10-05 §9.4, pin O17) ────────────────────────
  // Thirteen classes, landed across seven PRs. `LifecycleClass` has no "lands in" field — the manifest says what
  // IS, not what a plan will add — so which PR adds which row lives here, beside the assertion that reads it.
  // Each later PR appends its key to HISTORY_LANDED in the commit that adds its rows.
  const HISTORY_ROWS_BY_PR = {
    B1: ['history-store', 'history-migration-snapshot', 'history-store-id', 'history-spool', 'history-journal', 'history-switches'],
    B2: ['history-backups'],
    B3: ['history-scope-markers', 'history-card-files'],
    B4: ['history-export'],
    'W2-1': ['history-recall-off'],
    'W2-4': ['history-replay-out'],
    W3: ['history-steer-files'],
    // Overlord W1a (plan 2026-11-17-overlord-quiz-record.md §4): the replay quiz's single-arm module's --out.
    'Overlord W1a': ['history-quiz-single-out'],
  } as const;
  type HistoryPr = keyof typeof HISTORY_ROWS_BY_PR;
  const HISTORY_LANDED: readonly HistoryPr[] = ['B1', 'B2', 'B3', 'B4', 'W2-4', 'W2-1', 'W3', 'Overlord W1a'];

  it('the history classes are §9.4\'s thirteen and Overlord W1a\'s one, each declared by the PR its Lands-in column names, and none before it (O17)', () => {
    const all: string[] = Object.values(HISTORY_ROWS_BY_PR).flat();
    expect(new Set(all).size, 'a history class is listed under two PRs').toBe(all.length);
    expect(all).toHaveLength(14);
    const declared = new Set(LIFECYCLE.map((c) => c.name));
    for (const pr of Object.keys(HISTORY_ROWS_BY_PR) as HistoryPr[]) {
      for (const n of HISTORY_ROWS_BY_PR[pr]) {
        expect(declared.has(n), HISTORY_LANDED.includes(pr)
          ? `${n} lands in ${pr}, which has landed, and shared/lifecycle.ts declares no such class`
          : `${n} lands in ${pr} and is declared before it`).toBe(HISTORY_LANDED.includes(pr));
      }
    }
    expect(LIFECYCLE.map((c) => c.name).filter((n) => n.startsWith('history-')).sort(), 'a history class outside the table')
      .toEqual(HISTORY_LANDED.flatMap((pr) => [...HISTORY_ROWS_BY_PR[pr]]).sort());
  });

  it('every history class names its creators and its tier', () => {
    for (const c of LIFECYCLE.filter((x) => x.name.startsWith('history-'))) {
      expect(c.creators.length, `${c.name} names no creator`).toBeGreaterThan(0);
      for (const w of c.creators) expect(w.trim(), `${c.name} has a blank creator`).not.toBe('');
      expect(c.tier.trim(), `${c.name} has no tier`).not.toBe('');
      expect(c.bound.trim(), `${c.name} has no bound`).not.toBe('');
    }
  });

  it('declares history-store: an O class whose collector is the operator verb prune, created by the sweep through store.mjs', () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-store');
    expect(c, 'shared/lifecycle.ts declares no history-store class').toBeTruthy();
    expect(c!.pattern).toBe('O');
    expect(c!.creators).toEqual(['ccd/history/sweep.mjs (through store.mjs)']);
    expect(c!.collector).toContain('ccrc history prune');
    expect(c!.collector).toContain('stale temp');
    expect(c!.root).toContain('~/.ccrc/history/db/history.db');
    expect(c!.root).toContain('history.db.new.<pid>');
    expect(c!.root).toContain('.history.db.restore.<pid>');
    expect(c!.tier).toContain('default 50');
  });

  it('declares history-migration-snapshot: an R class the sweep collects, keeping the newest snapshot', () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-migration-snapshot');
    expect(c, 'shared/lifecycle.ts declares no history-migration-snapshot class').toBeTruthy();
    expect(c!.pattern).toBe('R');
    expect(c!.creators).toEqual(['ccd/history/sweep.mjs']);
    expect(c!.collector).toContain('ccd-history-sweep');
    expect(c!.collector).toContain('keeps the newest');
    expect(c!.root).toContain('backups/pre-v<N>.db');
    expect(c!.root).toContain('.pre-v<N>.attempt');
  });

  it('declares history-store-id: collector-less, kept with the store and removed only with it', () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-store-id');
    expect(c, 'shared/lifecycle.ts declares no history-store-id class').toBeTruthy();
    expect(c!.pattern).toBe('O');
    expect(c!.collector).toBeNull();
    expect(c!.ruling).toContain('kept with the store; removed only with it');
    for (const f of ['store.id', 'store.writer', 'store.id.pending', 'op']) expect(c!.root).toContain(f);
    // B2 adds two more files to the same row (D-5016's `pass`, D-5026's `pass-died`). `toContain('pass')` is already true of
    // 'while an --op pass runs', so each is pinned by the phrase that declares it, which goes when its name is dropped.
    expect(c!.root).toContain('pass while a scheduled pass runs');
    expect(c!.root).toContain('pass-died while a recorded death stands, until a pass commits a tick');
    // and how each goes: a pass removes its own marker, the next pass records a killed one, a committed tick removes the record.
    expect(c!.ruling).toContain('a scheduled pass removes its own pass in its finally');
    expect(c!.ruling).toContain('records a killed pass\'s leftover in pass-died and overwrites the marker');
    expect(c!.ruling).toContain('the first pass that commits a tick removes pass-died');
  });

  // W5h-2 Task 4 (D-5748, and review 467 F4's erratum): the tier's two marker bounds are the longest lines the op and pass grammars
  // take, measured here from lib's parsers rather than restated, so a grammar that widens or a tier that drifts goes red.
  it('the history-store-id tier states the longest op and pass marker lines the grammars accept: 119 B and 86 B (D-5748)', () => {
    const tier = LIFECYCLE.find((x) => x.name === 'history-store-id')!.tier;
    const BOOT = '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
    const passFields = ['9'.repeat(10), '9'.repeat(16), '9'.repeat(20)];
    const opFields = ['a'.repeat(32), ...passFields];
    const line = (f: string[]): string => `${f.join(' ')} ${BOOT}\n`;
    expect(parsePassMarker(line(passFields)), 'the longest pass marker parses').not.toBeNull();
    expect(parseOpMarker(line(opFields)), 'the longest op marker parses').not.toBeNull();
    for (let i = 0; i < passFields.length; i += 1) {
      expect(parsePassMarker(line(passFields.map((v, j) => (j === i ? `9${v}` : v)))), `pass field ${i} one longer`).toBeNull();
    }
    for (let i = 0; i < opFields.length; i += 1) {
      expect(parseOpMarker(line(opFields.map((v, j) => (j === i ? `${v[0]}${v}` : v)))), `op field ${i} one longer`).toBeNull();
    }
    expect(tier).toContain(`pass (a marker line of about 70 B, at most ${Buffer.byteLength(line(passFields))} B)`);
    expect(tier).toContain(`op (a marker line of about 77 B, at most ${Buffer.byteLength(line(opFields))} B)`);
    expect(tier).not.toContain('at most 87 B');
  });

  it('declares history-spool: an R class written by the hook, the CLI and the sweep, collected by the two-phase drain', () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-spool');
    expect(c, 'shared/lifecycle.ts declares no history-spool class').toBeTruthy();
    expect(c!.pattern).toBe('R');
    expect(c!.creators).toEqual(['ccd/session-hook.sh', 'ccd/history/cli.mjs', 'ccd/history/sweep.mjs']);
    expect(c!.collector).toContain('two-phase drain');
    expect(c!.collector).toContain('journaled and fsynced before');
    expect(c!.root).toContain('~/.ccrc/history/spool/');
    expect(c!.root).toContain('.draining/');
  });

  it('declares history-journal: collector-less, removed only with the store by --purge --purge-history', () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-journal');
    expect(c, 'shared/lifecycle.ts declares no history-journal class').toBeTruthy();
    expect(c!.pattern).toBe('O');
    expect(c!.collector).toBeNull();
    expect(c!.ruling).toContain('kept with the store; removed only with it');
    expect(c!.ruling).toContain('--purge --purge-history');
    expect(c!.root).toBe('~/.ccrc/history/journal/<store_id>/<YYYY-MM>.<writer>.jsonl');
    expect(c!.tier).toContain('journal-growth');
  });

  it('declares history-switches: operator files with no writer in the tree, touched by hand', () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-switches');
    expect(c, 'shared/lifecycle.ts declares no history-switches class').toBeTruthy();
    expect(c!.pattern).toBe('O');
    expect(c!.creators).toEqual(['operator shell']);
    expect(c!.collector).toBeNull();
    expect(c!.ruling).toContain('touched by hand; persists until removed');
    // B1's two, W2-2b's headless-on (W2-D49) and W4-1's agents-on (D-8151), each spelled from ~/.ccrc as lib's SWITCHES is; W3 adds the steer
    // markers to this root in its own PR
    expect(c!.root).toBe('~/.ccrc/history-off, ~/.ccrc/history-max-gb, ~/.ccrc/history/headless-on, ~/.ccrc/history/agents-on');
  });

  it('declares history-backups: an operator-made O class with no collector, created by --op backup, its stale .tmp removed by the next backup', () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-backups');
    expect(c, 'shared/lifecycle.ts declares no history-backups class').toBeTruthy();
    expect(c!.pattern).toBe('O');
    expect(c!.creators).toEqual(['ccd/history/sweep.mjs (--op backup)']);
    expect(c!.collector).toBeNull();
    expect(c!.ruling).toContain('ccrc history doctor --backup');
    expect(c!.ruling).toContain('remove by hand');
    expect(c!.ruling).toContain('removes a stale .tmp first');
    expect(c!.root).toBe('~/.ccrc/history/db/backups/<ts>.db, and its .<ts>.db.tmp while one is written');
    expect(c!.tier).toBe('one store size per backup');
  });

  it('declares history-export: an O class the sweep writes through store.mjs, kept with the store', () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-export');
    expect(c, 'shared/lifecycle.ts declares no history-export class').toBeTruthy();
    expect(c!.pattern).toBe('O');
    expect(c!.creators).toEqual(['ccd/history/sweep.mjs (through store.mjs)']);
    expect(c!.collector).toBeNull();
    expect(c!.ruling).toContain('kept with the store; removed only with it, or by hand by segment');
    expect(c!.ruling).toContain('stale .tmp');
    expect(c!.root).toContain('~/.ccrc/history/export/<store_id>/<seq>.<writer>.db');
    expect(c!.tier).toContain('256 MiB');
  });

  it('declares the server suite\'s per-run temp parent, an E class its own creator collects (#316)', () => {
    // One `ccrc-testrun-XXXXXX` directory per server vitest run, removed at teardown, by the signal arm, or by a
    // later run's reap. L0 cannot import the prefix, so the row's `root` is the one textual second copy of it,
    // and this case is what keeps the two in step. The quiet window has no copy at all: the row names it.
    const c = LIFECYCLE.find((x) => x.name === 'server-test-run-dirs');
    expect(c, 'shared/lifecycle.ts declares no server-test-run-dirs class').toBeTruthy();
    expect(c!.pattern).toBe('E');
    expect(c!.root).toContain(RUN_PREFIX);
    expect(c!.collector).toContain('run-tmp.globalsetup.mjs');
    expect(c!.collector).toContain('RUN_QUIET_S');
    // The sweep's test-run arm (DR-10, D-6622) is the second collector, for a root no later run visits.
    expect(c!.collector).toContain('ccd/ccd-tmp-sweep');
    expect(c!.collector).toContain('test-run arm');
    expect(`${c!.collector} ${c!.bound}`, 'the row carries a copy of RUN_QUIET_S\'s number').not.toContain(String(RUN_QUIET_S));
  });

  // ── ccrc history W1-B3 (spec 2026-10-05 §9.4, O17's B3 half) ────────────
  // The card line's two classes. Both are rolling (R):
  //   - the hook rewrites a session's scope marker on every PreCompact;
  //   - the sweep rewrites, consumes, withdraws and collects the card predictions.
  // Each collector promise has its own case in history-card.test.ts:
  //   - consumption: consumeAndWriteCards, counters card_consumed:<scope>;
  //   - withdrawal on a pass that runs no card step: withdrawCards, counters card_withdrawn:<reason>;
  //   - the 7-day purge: collectPurgedHistoryFiles, counters scope_files_purged and card_files_purged.
  // A collector promise with no test can go false without a red, which is why each one names its case here.
  it('declares history-scope-markers: an R class the hook writes and the sweep collects once its session is purged', () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-scope-markers');
    expect(c, 'shared/lifecycle.ts declares no history-scope-markers class').toBeTruthy();
    expect(c!.pattern).toBe('R');
    expect(c!.creators).toEqual(['ccd/session-hook.sh']);
    expect(c!.collector).toContain('ccd-history-sweep');
    expect(c!.collector).toContain('the files of purged sessions after 7 days');
    expect(c!.root).toBe('~/.ccrc/history/scope/<id>');
    expect(c!.tier).toBe('<=64 B per session');
    expect(c!.ruling).toBeNull();
  });

  it('declares history-card-files: an R class the sweep writes through card.mjs, deletes on consumption, withdraws on a pass that runs no card step and collects once its session is purged', () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-card-files');
    expect(c, 'shared/lifecycle.ts declares no history-card-files class').toBeTruthy();
    expect(c!.pattern).toBe('R');
    expect(c!.creators).toEqual(['ccd/history/sweep.mjs (through card.mjs)']);
    expect(c!.collector).toContain('ccd-history-sweep');
    expect(c!.collector).toContain('deleted on consumption');
    expect(c!.collector).toContain('withdrawn by a pass that runs no card step');
    expect(c!.collector).toContain('the files of purged sessions after 7 days');
    // §9.4: the record goes with its session's files.
    expect(c!.collector).toContain('the record included');
    expect(c!.root).toContain('~/.ccrc/history/card/<id>/<uuid>.txt');
    // R-recalloff-parity: the generation record Task 5 writes beside each prediction is in the same class, and
    // §9.4 names it in the root column.
    expect(c!.root, 'the class names no generation record').toContain('generation record <uuid>.gen');
    expect(c!.tier).toBe('<=512 B per session');
    expect(c!.ruling).toBeNull();
  });

  it("the B3 rows' numbers are the code's own: 7 days is PURGED_FILES_GRACE_MS, 512 B is CARD_LINE_MAX", async () => {
    // The manifest is L0 and imports nothing, so its prose numbers are bound here instead. The writer prints only
    // a grammar-valid line (at most 145 characters, 152 bytes with its LF), so the reader's CARD_LINE_MAX
    // character cap is the file's bound; with its generation record (37 B, R-recalloff-parity) a session holds at
    // most 189 B there.
    const { PURGED_FILES_GRACE_MS, CARD_LINE_MAX } = await import('../../ccd/history/lib.mjs');
    const days = PURGED_FILES_GRACE_MS / 86_400_000;
    expect(Number.isInteger(days), 'PURGED_FILES_GRACE_MS is not a whole number of days').toBe(true);
    for (const n of ['history-scope-markers', 'history-card-files']) {
      const c = LIFECYCLE.find((x) => x.name === n);
      expect(c, `shared/lifecycle.ts declares no ${n} class`).toBeTruthy();
      expect(c!.collector, `${n}'s collector names another grace than the sweep's`)
        .toContain(`the files of purged sessions after ${days} days`);
    }
    expect(LIFECYCLE.find((x) => x.name === 'history-card-files')!.tier).toBe(`<=${CARD_LINE_MAX} B per session`);
  });

  // ── ccrc history W3-1 (spec 2026-10-05 §9.4; plan 2026-10-29 Task 1B) ────────────────────────────────────────────
  // The steer file rides the card's per-session step, so its class is the card files' class in kind: the sweep writes it
  // through card.mjs, deletes it on consumption, withdraws it on a pass that runs no card step, and collects it with its
  // purged session. Each promise has its own case in history-card.test.ts (the steer file's lifecycle describe).
  it('declares history-steer-files: an R class the sweep writes through card.mjs on the card\'s lifecycle, 8 KB per session, with the lane map under steer/.lanes/', async () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-steer-files');
    expect(c, 'shared/lifecycle.ts declares no history-steer-files class').toBeTruthy();
    expect(c!.pattern).toBe('R');
    expect(c!.creators).toEqual(['ccd/history/sweep.mjs (through card.mjs)']);
    expect(c!.collector).toContain('ccd-history-sweep');
    expect(c!.collector).toContain('deleted on consumption');
    expect(c!.collector).toContain('withdrawn by a pass that runs no card step');
    expect(c!.root).toBe('~/.ccrc/history/steer/<id>/, and the lane map steer/.lanes/<wrapper>');
    expect(c!.ruling).toBeNull();
    // The manifest is L0 and imports nothing, so its prose numbers are bound to the code's own here, as the B3 rows' are.
    const { PURGED_FILES_GRACE_MS, STEER_FILE_MAX } = await import('../../ccd/history/lib.mjs');
    expect(c!.collector, "the collector names another grace than the sweep's")
      .toContain(`the files of purged sessions after ${PURGED_FILES_GRACE_MS / 86_400_000} days`);
    expect(c!.collector, 'spec §9.4: a lane file whose account left the roster is removed on the next tick')
      .toContain('a lane file whose account left the roster is removed on the next tick');
    expect(c!.tier).toBe(`<=${STEER_FILE_MAX / 1024} KB per session; one word per rostered account`);
  });

  // ── ccrc history W2-4 (spec 2026-10-05 §9.4, O17's W2-4 half; W2-D9, W2-D53) ──────────────────────────────────────
  // The replay driver's --out. Operator-made: the operator names the directory and removes it by hand once the W2
  // decision is recorded, so the class has no collector and carries the ruling instead. The marker's name in the
  // row is the code's own: the manifest is L0 and imports nothing, so it is bound here, as the B3 numbers are above.
  it('declares history-replay-out: the W2 driver\'s --out, an O class it creates, with no collector, removed by hand once the W2 decision is recorded', async () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-replay-out');
    expect(c, 'shared/lifecycle.ts declares no history-replay-out class').toBeTruthy();
    expect(c!.pattern).toBe('O');
    expect(c!.creators).toEqual(['deploy/history-replay.mjs']);
    expect(c!.collector).toBeNull();
    expect(c!.ruling).toContain('removed by hand once the W2 decision is recorded');
    expect(c!.bound).toBe('one W2 run, until the W2 decision is recorded');
    expect(c!.root).toContain('outside any git tree');
    expect(c!.root).toContain('mode 0700');
    const { OUT_MARKER } = await import('../../deploy/history-replay.mjs');
    expect(c!.root, 'the row names another marker than the driver writes').toContain(`marked by ${OUT_MARKER}`);
  });

  // ── Overlord W1a (plan 2026-11-17-overlord-quiz-record.md §4): the replay quiz's single-arm module's --out ─────────────
  // A class of its own, so history-replay-out keeps describing one W2 run, unchanged. Operator-made, with no collector; the
  // marker's name in the row is the module's own, bound here as the driver's is above.
  it('declares history-quiz-single-out: the single-arm module\'s --out, an O class it creates, with no collector, beside the driver\'s marker', async () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-quiz-single-out');
    expect(c, 'shared/lifecycle.ts declares no history-quiz-single-out class').toBeTruthy();
    expect(c!.pattern).toBe('O');
    // Run 3212: the weekly unattended run names these directories too, and collects its own week directories.
    expect(c!.creators).toEqual(['deploy/history-quiz-single.mjs', 'deploy/history-quiz-unattended.mjs (through the module)']);
    expect(c!.collector).toContain('deploy/history-quiz-unattended.mjs');
    // Review 3232 F10: what the runner never collects (a hand-run --out, a setup directory left after a refusal) keeps a ruling.
    expect(c!.ruling).toContain('removed by hand once its run is confirmed or discarded');
    expect(c!.ruling).toContain('a hand-run --out');
    const { KEEP_WEEKS } = await import('../../deploy/history-quiz-unattended.mjs');
    expect(KEEP_WEEKS, 'the row names another keep count than the runner prunes to').toBe(4);
    expect(c!.collector).toContain('beyond the newest four');
    expect(c!.bound).toBe('the setup directory for as long as the quiz lane runs; a week directory until its run is confirmed or discarded');
    expect(c!.root).toContain('outside any git tree');
    expect(c!.root).toContain('mode 0700');
    const { OUT_MARKER } = await import('../../deploy/history-quiz-single.mjs');
    expect(c!.root, 'the row names another marker than the module writes').toContain(`marked by ${OUT_MARKER as string} beside the driver's own marker`);
    expect(LIFECYCLE.find((x) => x.name === 'history-replay-out')!.creators, 'the W2 class is unchanged').toEqual(['deploy/history-replay.mjs']);
  });

  // Run 3212: the weekly unattended run's own record under ~/.ccrc/quiz/, bound to the runner's own file names.
  it('declares quiz-unattended: the runner\'s state, lock, journal and marker temp, ccrc-owned with no collector', async () => {
    const c = LIFECYCLE.find((x) => x.name === 'quiz-unattended');
    expect(c, 'shared/lifecycle.ts declares no quiz-unattended class').toBeTruthy();
    expect(c!.creators).toEqual(['deploy/history-quiz-unattended.mjs']);
    expect(c!.collector).toBeNull();
    const { STATE_FILE, LOCK_FILE } = await import('../../deploy/history-quiz-unattended.mjs');
    for (const name of [STATE_FILE as string, LOCK_FILE as string, 'journal.log', 'headless-on.tmp.<pid>']) expect(c!.root).toContain(path.basename(name));
  });

  // ── ccrc history W2-1 (spec 2026-10-05 §9.4, O17's W2-1 half; W2-D9, W2-D28) ──────────────────────────────────────
  // The replay eval's control arm. sweep.mjs's --op recall-off is its one writer (O13), through its temp recall-off/~tmp.<pid>,
  // which the next recall-off pass removes; the operator verbs collect it, `recall-off --clear-all` at W2 close. The manifest is
  // L0 and imports nothing, so the per-file bound is bound here to the code's own UUID grammar, as the B3 numbers are above.
  it('declares history-recall-off: the eval\'s control arm, an O class sweep.mjs writes through --op recall-off, collected by the operator verbs', async () => {
    const c = LIFECYCLE.find((x) => x.name === 'history-recall-off');
    expect(c, 'shared/lifecycle.ts declares no history-recall-off class').toBeTruthy();
    expect(c!.pattern).toBe('O');
    expect(c!.creators).toEqual(['ccd/history/sweep.mjs (--op recall-off)']);
    expect(c!.root).toContain('~/.ccrc/history/recall-off/<id>');
    expect(c!.root, 'the row names its temp').toContain('recall-off/~tmp.<pid>');
    expect(c!.collector).toContain('ccrc history recall-off <id> --clear');
    expect(c!.collector).toContain('recall-off --clear-all at W2 close');
    expect(c!.ruling).toBeNull();
    const { UUID_RE } = await import('../../ccd/history/lib.mjs');
    const g = '0189abcd-1234-4678-9abc-0123456789ab';
    expect(UUID_RE.test(g), 'CONTROL: a generation the grammar takes').toBe(true);
    expect(c!.tier).toContain(`at most ${Buffer.byteLength(`${g}\n`)} B`);
  });

  // ── ccrc history W2-2b (spec 2026-10-05 §9.4, O17; W2-D9, W2-D49, W2-D44; D-5768) ──────────────────────────────────
  // headless-on joins B1's switches row: the one switch with content, a store line and one line per listed family. The
  // manifest is L0 and imports nothing, so the row names HEADLESS_LIST_MAX_BYTES as text and carries its KiB figure; this
  // case holds the figure to lib's constant and to the grammar, and the paths to SWITCHES, as the B3 numbers are above.
  it('the history-switches tier is lib\'s: headless-on is bounded at HEADLESS_LIST_MAX_BYTES in KiB, which the marker grammar takes exactly, with one store line plus one line per family (W2-2b Task 5)', async () => {
    const { HEADLESS_LIST_MAX_BYTES, SWITCHES, parseHeadlessList, formatHeadlessList } = await import('../../ccd/history/lib.mjs');
    const c = LIFECYCLE.find((x) => x.name === 'history-switches');
    expect(c, 'shared/lifecycle.ts declares no history-switches class').toBeTruthy();
    expect(c!.root.split(', '), 'the row spells a switch otherwise than lib\'s SWITCHES')
      .toEqual([SWITCHES.off, SWITCHES.maxGb, SWITCHES.headlessOn, SWITCHES.agentsOn].map((s) => `~/${s}`));
    expect(HEADLESS_LIST_MAX_BYTES % 1024, 'CONTROL: the bound is a whole number of KiB').toBe(0);
    expect(c!.tier).toBe('<64 B each; `headless-on` bounded at ' + `${HEADLESS_LIST_MAX_BYTES / 1024}` + ' KiB (HEADLESS_LIST_MAX_BYTES), one store line plus one line per listed family');
    // The grammar takes exactly the bound the row states: a marker of HEADLESS_LIST_MAX_BYTES bytes parses, one more does not.
    const STORE = ['1b2c3d4e', '5f60', '4a7b', '8c9d', '0e1f2a3b4c5d'].join('-');
    const GEN = ['2c3d4e5f', '6071', '4b8c', '9d0e', '1f2a3b4c5d6e'].join('-');
    const head = `store ${STORE}\nwrap-a-demo ${GEN}\nwrap-b-demo -\n#`;
    const sized = (n: number): string => `${head}${'x'.repeat(n - Buffer.byteLength(head) - 1)}\n`;
    expect(Buffer.byteLength(sized(HEADLESS_LIST_MAX_BYTES)), 'CONTROL: the fixture is the bound exactly').toBe(HEADLESS_LIST_MAX_BYTES);
    expect(parseHeadlessList(sized(HEADLESS_LIST_MAX_BYTES)).ok, 'a marker of exactly the bound is refused').toBe(true);
    const over = parseHeadlessList(sized(HEADLESS_LIST_MAX_BYTES + 1));
    expect(over.ok, 'a marker one byte over the bound parses').toBe(false);
    expect((over as { reason?: string }).reason).toBe('headless-malformed');
    // "one store line plus one line per listed family": the formatter's text for two families, a legacy one among them.
    const text = formatHeadlessList({ storeId: STORE, pairs: [{ ccrcId: 'wrap-a-demo', generation: GEN }, { ccrcId: 'wrap-b-demo', generation: '' }] });
    expect(text.split('\n').filter((l) => l !== '' && !l.startsWith('#'))).toEqual([`store ${STORE}`, `wrap-a-demo ${GEN}`, 'wrap-b-demo -']);
    expect(parseHeadlessList(text).ok, 'CONTROL: the formatter\'s text is a marker the grammar takes').toBe(true);
  });
});

describe('docs W2 — ccdEnding: the single reader of killed and signal, and cutShort read through it', () => {
  const r = (killed: CcdResult['killed'], signal: CcdResult['signal']): CcdResult =>
    ({ ran: true as const, ok: false, stdout: '', stderr: '', killed, signal });
  const U = UNMEASURED;
  // Every (killed, signal) cell, killed in {true, false, UNMEASURED} by signal in {null, SIGKILL, SIGTERM, UNMEASURED}.
  // The UNMEASURED signal column is the token trap: `UNMEASURED` is a string, so a reader that tests the signal by
  // its javascript type reads the token as a signal name.
  const TABLE: readonly (readonly [CcdResult['killed'], CcdResult['signal'], CcdEnding])[] = [
    [true, null, { kind: 'deadline' }],
    [true, 'SIGKILL', { kind: 'deadline' }],
    [true, 'SIGTERM', { kind: 'deadline' }],
    [true, U, { kind: 'deadline' }],
    [false, null, { kind: 'exited' }],
    [false, 'SIGKILL', { kind: 'signal', signal: 'SIGKILL' }],
    [false, 'SIGTERM', { kind: 'signal', signal: 'SIGTERM' }],
    [false, U, { kind: 'unmeasured' }],
    [U, null, { kind: 'exited' }],
    [U, 'SIGKILL', { kind: 'signal', signal: 'SIGKILL' }],
    [U, 'SIGTERM', { kind: 'signal', signal: 'SIGTERM' }],
    [U, U, { kind: 'unmeasured' }],
  ];

  it.each(TABLE)('killed %s, signal %s ends as %j', (killed, signal, want) => {
    expect(ccdEnding(r(killed, signal))).toEqual(want);
  });

  it('cutShort answers what the ending says, cell for cell: deadline and signal adopt, unmeasured is UNMEASURED', () => {
    for (const [killed, signal, ending] of TABLE) {
      const want = ending.kind === 'unmeasured' ? UNMEASURED : ending.kind !== 'exited';
      expect(cutShort(r(killed, signal)), `killed ${String(killed)}, signal ${String(signal)}`).toBe(want);
    }
  });
});
