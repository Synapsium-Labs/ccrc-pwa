// program-leverage wave 2 (F2), spec section 4 item 1
// (`docs/superpowers/plans/2026-08-28-program-leverage-wave2-f2.md`).
//
// A dispatch now MEASURES whether the worker it just bound has the ccrc-worker
// skill installed on the home it is running from, and says so on its own
// response. Two properties are load-bearing and each is pinned here:
//
//   ABSENCE-PERMITS — the preflight never refuses. An `absent` dispatch is a
//   real dispatch whose worker will read a brief without its standing protocol;
//   refusing instead would trade a degraded wave for no wave at all.
//
//   ABSENT IS NOT UNMEASURABLE — one is evidence about the fleet, the other an
//   admission about the measurement. A coordinator acts on them differently, so
//   they must never arrive as the same value.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { dispatchRun, type DispatchRunDeps } from '../src/coord/dispatch.js';
import { clearSender } from '../src/inject/send.js';
import type { CcdResult } from '../src/lifecycle.js';
import type { CcdArgv } from '../src/ccdargv.js';
import { configDirFor } from '../src/config.js';
import { localIO } from '../src/io.js';
import { degradedReadIO } from './ioDoubles.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';
import { findTemplate } from '../src/flows/templates.js';
import { WORKER_KICKOFF_PREFIX } from '../src/coord/dispatch.js';
import { FLOW_BRIEF_FAILED } from '../src/flows/briefShadow.js';

/** Flows wave 3a (carried from wave 2's review): a switch that makes the shadow decider throw, for one case. Off, the real
 *  decider answers, so every other case in this file reads what it always read. */
const deciderThrows = vi.hoisted(() => ({ on: false }));
vi.mock('../src/flows/briefShadow.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/flows/briefShadow.js')>();
  return { ...real, flowBriefShadow: (input: Parameters<typeof real.flowBriefShadow>[0]): string => {
    if (deciderThrows.on) throw new Error('the decider failed');
    return real.flowBriefShadow(input);
  } };
});
afterEach(() => { deciderThrows.on = false; });

const PROJECT = 'demo';
const NEW_ID = 'demo-quiet-basin';

/** The registry-row field set every dispatch fixture writes. Lifted from
 *  `dispatch-adopt.test.ts`'s `seedRow`, which owns the canonical copy — if that
 *  one drifts, this one is wrong. */
const seedRow = (home: string, id: string): void => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields: Record<string, string> = {
    wrapper: 'claude', project: PROJECT, workdir: `/w/${id}`, uuid: `u-${id}`, started: '1',
    workspace: id, branch: `ws/${id}`, base: 'origin/main',
  };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
};

interface Cfg {
  /** Flows wave 2: runs on the store before the programme's row is first written (a default flow, say). */
  beforeOpen?: (coord: CoordStore) => void;
  /** Plant a real SKILL.md in the wrapper's config dir. */
  installed: boolean;
  /** Force the SKILL.md read to fail (the remote-fleet shape: a dropped round trip). */
  degraded?: boolean;
  /** Model a wrapper this box's roster does not carry — `configDirFor` answers
   *  undefined, so no read is ever issued. */
  unrostered?: boolean;
}

const harness = async (cfg: Cfg) => {
  const home = mkTmp('ccrc-dispatch-skill-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });

  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  cfg.beforeOpen?.(coord);
  const opened = coord.openRun({
    program: 'program-leverage', title: 'F2', project: PROJECT,
    wave: 1, waveOf: 8, claimedBy: 'ccrc-pwa-coordinator',
  });
  if (!('id' in opened)) throw new Error(`fixture openRun refused: ${JSON.stringify(opened)}`);

  const argvs: string[][] = [];
  const runCcd = async (argv: CcdArgv): Promise<CcdResult> => {
    argvs.push([...argv]);
    if (argv[0] === 'ws-add') seedRow(home, NEW_ID);
    return { ran: true, ok: true, stdout: '', stderr: '', killed: false, signal: null };
  };

  const base = testDeps(home, async () => ({ ran: true, code: 0, stdout: '', stderr: '' }));
  const conf = base.cfg;

  // The fixture roster maps wrapper `claude` to suffix `.claude`, and NOTHING in
  // the fixture creates that directory — so `present` has to be planted by hand
  // and `absent` is what an untouched fixture home honestly reports.
  if (cfg.installed) {
    const dir = path.join(configDirFor(conf, 'claude')!, 'skills', 'ccrc-worker');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'SKILL.md'), '---\nname: ccrc-worker\n---\n');
  }

  const io = cfg.degraded === true
    ? degradedReadIO((p) => p.endsWith(path.join('ccrc-worker', 'SKILL.md')))
    : localIO;

  const deps = {
    ...base, io, coord, runCcd,
    configDir: cfg.unrostered === true
      ? (): string | undefined => undefined
      : (w: string): string | undefined => configDirFor(conf, w),
    turnVerdict: async () => 'idle' as const, sendClear: clearSender(base),
  } as DispatchRunDeps;

  return {
    coord, runId: opened.id, argvs,
    dispatch: () => dispatchRun(deps, opened.id, 'go', undefined),
    details: (): (string | null)[] => coord.runEvents(opened.id).map((e) => e.detail),
  };
};

describe('the dispatch preflight measures the worker skill and never refuses', () => {
  it('reports present when the installer has run on that home', async () => {
    const h = await harness({ installed: true });
    expect(await h.dispatch()).toMatchObject({ ok: true, skillState: 'present' });
  });

  it('reports absent, and STILL DISPATCHES, when the home has no skill', async () => {
    // Absence-permits, stated as an assertion: the run advanced, the brief was
    // queued, and the only thing that changed is that the coordinator now knows.
    const h = await harness({ installed: false });
    expect(await h.dispatch()).toMatchObject({
      ok: true, skillState: 'absent', briefQueued: true, sessionId: NEW_ID,
    });
  });

  it('an absent skill installs NOTHING inside the dispatch: the serialised path runs no skill-ensure (D-8126, A7-5)', async () => {
    // The route runs `dispatchRun` inside the coordination serialiser. The self-install is the watcher's lane
    // (`skillInstallLane.ts`), which reads this preflight row after the dispatch returned, so no close, reclaim or other
    // dispatch ever waits behind two installers.
    const h = await harness({ installed: false });
    expect(await h.dispatch()).toMatchObject({ ok: true, skillState: 'absent' });
    expect(h.argvs.filter((a) => a.includes('skill-ensure'))).toEqual([]);
    expect(h.details()).toContain('skill-preflight:absent');
    expect(h.details().filter((d) => d?.startsWith('skill-install:') === true)).toEqual([]);
  });

  it('reports unmeasurable, distinctly from absent, when the read FAILED', async () => {
    const h = await harness({ installed: true, degraded: true });
    expect(await h.dispatch()).toMatchObject({ ok: true, skillState: 'unmeasurable' });
  });

  it('reports unmeasurable when this box roster does not carry the wrapper', async () => {
    // `configDirFor` answers undefined for an unrostered wrapper — a deployment
    // gap the roster is read once at boot to fix, not a read that failed and not
    // a skill that is missing. No file was consulted, so `absent` would be a
    // claim about a home nothing ever looked at.
    const h = await harness({ installed: true, unrostered: true });
    expect(await h.dispatch()).toMatchObject({ ok: true, skillState: 'unmeasurable' });
  });

  it('records the measurement on the run trail, on every one of the three answers', async () => {
    // On ALL THREE, not just the interesting two: if the row were written only
    // for absent/unmeasurable, the ABSENCE of a row would mean either `present`
    // or "an older build with no preflight" — a second overloaded null, one
    // layer down from the one this field exists to delete.
    for (const [cfg, expected] of [
      [{ installed: true }, 'skill-preflight:present'],
      [{ installed: false }, 'skill-preflight:absent'],
      [{ installed: true, degraded: true }, 'skill-preflight:unmeasurable'],
    ] as const) {
      const h = await harness(cfg);
      await h.dispatch();
      expect(h.details(), JSON.stringify(cfg)).toContain(expected);
    }
  });

  it('never CALLS the configDir port when there is no wrapper to map', async () => {
    // The resume arm tolerates a session whose registry row is absent from a
    // listable registry — the "honest stale" case it proceeds past on purpose.
    // There is then no wrapper at all, and the preflight must not invent one.
    //
    // Pinning the CALL, not just the answer, is deliberate: today
    // `configDirFor(cfg, '')` happens to miss (no account id can be empty), so
    // a mutant passing `wrapper ?? ''` returns undefined too and is
    // behaviourally equivalent — MEASURED, it survived. What it would stop
    // being is safe the moment `configDirFor` grows any fallback, and
    // `idHomeWrapper` already has one (`roster.upstreamId`) for a neighbouring
    // question. So the invariant is that the port is never consulted about a
    // wrapper we do not have.
    const home = mkTmp('ccrc-dispatch-skill-');
    mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
    const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
    const opened = coord.openRun({
      program: 'program-leverage', title: 'F2 resume', project: PROJECT,
      wave: 2, waveOf: 8, claimedBy: 'ccrc-pwa-coordinator',
    });
    if (!('id' in opened)) throw new Error('fixture openRun refused');
    // Bind a session that has NO registry row — the resume arm's tolerated case.
    coord.setSession(opened.id, 'demo-ghost-session');

    const base = testDeps(home, async () => ({ ran: true, code: 0, stdout: '', stderr: '' }));
    const asked: string[] = [];
    const deps = {
      ...base, io: localIO, coord,
      runCcd: async (): Promise<CcdResult> =>
        ({ ran: true, ok: true, stdout: '', stderr: '', killed: false, signal: null }),
      configDir: (w: string): string | undefined => {
        asked.push(w);
        return configDirFor(base.cfg, w);
      },
      turnVerdict: async () => 'idle' as const, sendClear: clearSender(base),
    } as DispatchRunDeps;

    // D-5238, D-5273: with no row there is no wrapper to read a live file under, so the live `/clear` gate cannot measure
    // the turn and refuses `status-unmeasurable` before the hold — the honest-stale row no longer reaches the
    // preflight. The invariant this case pins still holds on that path: nobody asked the roster about a wrapper.
    const out = await dispatchRun(deps, opened.id, 'go', undefined);
    expect(out).toEqual({ ok: false, kind: 'refused', code: 'status-unmeasurable' });
    expect(asked, 'the preflight asked the roster about a wrapper it never had').toEqual([]);
  });

  it('writes the preflight row with the state the run already rests in', async () => {
    // The row is written AFTER the commit, so its toState is `dispatched` and
    // the push tag it mints (`run-<id>-dispatched`) is the transition row's own.
    // Written BEFORE the commit it would carry `planned` and push a
    // notification naming a state the run has already left —
    // `recordRunEvent`'s own docstring warns about exactly that.
    const h = await harness({ installed: true });
    await h.dispatch();
    const pre = h.coord.runEvents(h.runId).find((e) => e.detail?.startsWith('skill-preflight:'));
    expect(pre, 'no skill-preflight row was written').toBeDefined();
    expect(pre!.toState).toBe('dispatched');
    expect(pre!.fromState).toBe('dispatched');
  });
});

// Flows wave 2 (plan 2026-11-19-flows-w2 Task 4): every work dispatch records the brief the pinned flow would compose.
describe('the flow brief shadow on a dispatch', () => {
  it('records no-flow when the programme pinned none, and the brief is untouched', async () => {
    const h = await harness({ installed: true });
    await h.dispatch();
    expect(h.details()).toContain('flow-brief:no-flow');
  });

  it('records the composed brief\'s size beside today\'s, with what the server could not fill', async () => {
    let flowId = 0;
    const h = await harness({ installed: true, beforeOpen: (coord) => {
      const doc = structuredClone(findTemplate('ccrc')!.doc);
      flowId = coord.createFlow(doc, { template: 'ccrc', version: 1 }, 1);
      coord.publishFlow(flowId, doc, 2);
      coord.setDefaultFlow(flowId);
    } });
    expect(await h.dispatch()).toMatchObject({ ok: true });
    const today = new TextEncoder().encode(`${WORKER_KICKOFF_PREFIX}go`).length;
    const line = h.details().find((d) => d?.startsWith('flow-brief:'));
    expect(line).toMatch(new RegExp(`^flow-brief:composed ${flowId}@1 bytes=\\d+ today=${today} missing=plan\\.path$`));
  });

  /** Publishes ccrc@1's copy and names it the default, before the programme's row is first written. */
  const pinCcrc = (into: { flowId: number }) => (coord: CoordStore): void => {
    const doc = structuredClone(findTemplate('ccrc')!.doc);
    into.flowId = coord.createFlow(doc, { template: 'ccrc', version: 1 }, 1);
    coord.publishFlow(into.flowId, doc, 2);
    coord.setDefaultFlow(into.flowId);
  };
  const briefBodies = (coord: CoordStore): string[] =>
    (coord.db.prepare("SELECT body FROM mail WHERE subject = 'wave-brief' ORDER BY id").all() as { body: string }[]).map((r) => r.body);

  // Review 4492 F2, the plan's own guard (Task 4, Acceptance 3): with a pin, the shadow is recorded and the brief the worker
  // gets is byte for byte the brief the same dispatch sends with no pin.
  it('a pinned flow changes no brief: the queued mail equals the unpinned dispatch\'s, byte for byte', async () => {
    const plain = await harness({ installed: true });
    expect(await plain.dispatch()).toMatchObject({ ok: true, briefQueued: true });
    const pinned = { flowId: 0 };
    const h = await harness({ installed: true, beforeOpen: pinCcrc(pinned) });
    expect(await h.dispatch()).toMatchObject({ ok: true, briefQueued: true });
    expect(h.details().find((d) => d?.startsWith('flow-brief:'))).toMatch(new RegExp(`^flow-brief:composed ${pinned.flowId}@1 `));
    expect(briefBodies(plain.coord)).toEqual([`${WORKER_KICKOFF_PREFIX}go`]);
    expect(briefBodies(h.coord)).toEqual(briefBodies(plain.coord));
  });

  // Flows wave 3a, carried from wave 2's review: the decider's call sits inside the shadow's try, so a decider that throws
  // records its own word and the brief mail still goes, byte for byte the brief an unpinned dispatch sends.
  it('a decider that throws records flow-brief:failed, and the brief is still queued', async () => {
    const pinned = { flowId: 0 };
    const h = await harness({ installed: true, beforeOpen: pinCcrc(pinned) });
    deciderThrows.on = true;
    expect(await h.dispatch()).toMatchObject({ ok: true, briefQueued: true });
    expect(h.details().filter((d) => d?.startsWith('flow-brief:'))).toEqual([FLOW_BRIEF_FAILED]);
    expect(briefBodies(h.coord)).toEqual([`${WORKER_KICKOFF_PREFIX}go`]);
  });

  // Review 4492 F8 (the plan's Review Focus): a pinned version whose stored document no longer parses reads `unreadable`,
  // through the real read of the version row, never `no-flow`.
  it('a pinned version whose stored document no longer parses records unreadable, through the real read', async () => {
    const pinned = { flowId: 0 };
    const h = await harness({ installed: true, beforeOpen: pinCcrc(pinned) });
    h.coord.db.prepare('UPDATE flow_versions SET doc = ? WHERE flowId = ? AND version = 1').run('{"schema":99}', pinned.flowId);
    expect(await h.dispatch()).toMatchObject({ ok: true });
    expect(h.details().filter((d) => d?.startsWith('flow-brief:'))).toEqual([`flow-brief:unreadable ${pinned.flowId}@1`]);
  });
});
