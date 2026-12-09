// Overlord wave 355 (the operator's request: the session's side panel shows its generation next to Renew now). The server
// half: `assembleFleet` carries each row's `generation`, read ONCE per assembly, and `reviveFleetSession` keeps it. Red first:
// before this change a fleet row carried no generation at all.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { reviveFleetSession, type FleetSession } from '../../shared/api.js';
import { TRIGGER_CLASSES, type GenerationState, type TriggerClass } from '../../shared/continuity.js';
import {
  GENERATION_DUE_CLASSES, sessionGenerationOf, type GenerationDueClass, type GenerationHeadroom,
} from '../../shared/sessionGeneration.js';
import { loadConfig } from '../src/config.js';
import { Tmux } from '../src/exec.js';
import { assembleFleet } from '../src/fleet.js';
import { liveStateReaderOver } from '../src/livestate.js';
import { localIO } from '../src/io.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { seedRoster } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const NOW_S = 1784600000;
const mkCoord = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-gen-wire-'), '.ccrc', 'coord.db')));

let starts = 0;
/** One live generation of `identity`, minted for `sessionId`, then set to the term, number and state columns a walk leaves. */
function generation(coord: CoordStore, o: { identity: string; sessionId: string; term?: number; n?: number; state?: GenerationState;
  shadowState?: GenerationState | null; due?: [string | null, string | null] }): number {
  starts += 1;
  const s = coord.insertStart({ sessionId: o.sessionId, reportId: `r-${starts}`, uuid: `${String(starts).padStart(8, '0')}-0000-4000-8000-000000000000`,
    source: 'startup', model: null, rowIncarnation: 'inc', reportedAt: starts, receivedAt: starts });
  if (!s.ok) throw new Error('start not recorded');
  const w = coord.mintGeneration({ identity: o.identity, sessionId: o.sessionId, role: 'coordinator', term: 1, rowIncarnation: 'inc',
    startId: s.id, startReportedAt: starts, resumed: false, model: null, lane: 'lane-a', host: null, outcome: 'woken', mono: starts,
    proc: 'p1', now: starts }, null, true);
  if (!w.ok) throw new Error(`mint: ${w.kind}`);
  const shadow = o.shadowState ?? null;
  coord.db.prepare('UPDATE continuity_generations SET term = ?, n = ?, state = ?, shadowState = ?, walk = ? WHERE id = ?')
    .run(o.term ?? 1, o.n ?? 1, o.state ?? 'active', shadow, shadow === null ? 'live' : 'shadow', w.id);
  if (o.due !== undefined) {
    coord.db.prepare('UPDATE continuity_generations SET dueWhy = ?, dueClass = ?, dueSince = ? WHERE id = ?')
      .run(o.due[0], o.due[1], o.due[0] === null ? null : 1, w.id);
  }
  return w.id;
}

const designate = (coord: CoordStore, sessionId: string): void => {
  coord.db.exec(`INSERT INTO overlord_designation (id, sessionId, generation, term, designatedTerm, model, accountPools, actor, updatedAt)
    VALUES (1, '${sessionId}', 'generation-a', 1, 1, 'opus', '{"pools":[],"untagged":true}', 'actor', 1)`);
};

const seedSession = (home: string, id: string): void => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields = { wrapper: 'claude', project: 'demo', workdir: `/data/projects/${id}`, uuid: '1'.repeat(36), started: '1' };
  for (const [k, v] of Object.entries(fields)) writeFileSync(path.join(reg, `${id}.${k}`), v);
};
const home = (...ids: string[]): string => {
  const h = mkTmp('ccrc-');
  seedRoster(h);
  for (const id of ids) seedSession(h, id);
  return h;
};
const dead = new Tmux(async () => ({ ran: true, code: 1, stdout: '', stderr: '' }));
const assemble = (h: string, coord?: CoordStore, generationHeadroom?: ReadonlyMap<number, GenerationHeadroom>): Promise<FleetSession[]> =>
  assembleFleet(localIO, loadConfig({ CCRC_HOME: h }), dead, liveStateReaderOver(localIO), NOW_S, { coord, generationHeadroom });
const rowOf = (fleet: FleetSession[], id: string): FleetSession => fleet.find((s) => s.id === id)!;

/** The store with each named member counted, and optionally replaced. Every other member is the store's own. */
function counted(coord: CoordStore, replace: Partial<Record<'liveGenerations' | 'designationRead', () => unknown>> = {}): {
  coord: CoordStore; calls: Record<string, number>;
} {
  const calls: Record<string, number> = { liveGenerations: 0, designationRead: 0 };
  const proxy = new Proxy(coord, {
    get(t, p) {
      if (p === 'liveGenerations' || p === 'designationRead') {
        return () => { calls[p] += 1; return replace[p] !== undefined ? replace[p]() : t[p](); };
      }
      const v = Reflect.get(t, p, t) as unknown;
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v;
    },
  });
  return { coord: proxy, calls };
}

const NO_DUE = { due: { kind: 'none' } } as const;

describe('assembleFleet carries each row\'s generation (wave 355)', () => {
  it('a coordinator\'s live term and number; a session with none carries none', async () => {
    const coord = mkCoord();
    generation(coord, { identity: 'demo-coord', sessionId: 'demo-coord', n: 70 });
    const fleet = await assemble(home('demo-coord', 'demo-main'), coord);
    expect(rowOf(fleet, 'demo-coord').generation).toEqual({ kind: 'live', term: 1, n: 70, ...NO_DUE });
    expect(rowOf(fleet, 'demo-main').generation).toEqual({ kind: 'none' });
  });

  it('the due is the row\'s own dueWhy and dueClass; one without the other is unmeasured', async () => {
    const coord = mkCoord();
    generation(coord, { identity: 'demo-due', sessionId: 'demo-due', n: 8, due: ['two-compactions', 'soft'] });
    generation(coord, { identity: 'demo-half', sessionId: 'demo-half', n: 8, due: ['hard-cap', null] });
    const fleet = await assemble(home('demo-due', 'demo-half'), coord);
    expect(rowOf(fleet, 'demo-due').generation).toEqual({ kind: 'live', term: 1, n: 8, due: { kind: 'due', why: 'two-compactions', cls: 'soft' } });
    expect(rowOf(fleet, 'demo-half').generation).toEqual({ kind: 'live', term: 1, n: 8, due: { kind: 'unmeasured' } });
  });

  it('the headroom the lane judged rides by generation id; one it did not judge is unmeasured; no map, no key', async () => {
    const coord = mkCoord();
    const judged = generation(coord, { identity: 'demo-a', sessionId: 'demo-a', n: 2 });
    generation(coord, { identity: 'demo-b', sessionId: 'demo-b', n: 3 });
    const h = home('demo-a', 'demo-b');
    const map = new Map<number, GenerationHeadroom>([[judged, { kind: 'measured', fraction: 0.62, row: 'hard-cap' }]]);
    const fleet = await assemble(h, coord, map);
    expect(rowOf(fleet, 'demo-a').generation).toEqual({ kind: 'live', term: 1, n: 2, ...NO_DUE,
      headroom: { kind: 'measured', fraction: 0.62, row: 'hard-cap' } });
    expect(rowOf(fleet, 'demo-b').generation).toEqual({ kind: 'live', term: 1, n: 3, ...NO_DUE,
      headroom: { kind: 'unmeasured', why: 'the generations lane has not judged it' } });
    expect(rowOf(await assemble(h, coord), 'demo-a').generation).not.toHaveProperty('headroom');
  });

  it('a later term, and a phase only when the state column is not plainly live: a shadow walk renews nothing', async () => {
    const coord = mkCoord();
    generation(coord, { identity: 'demo-t2', sessionId: 'demo-t2', term: 2, n: 4 });
    generation(coord, { identity: 'demo-renewing', sessionId: 'demo-renewing', n: 9, state: 'draining' });
    generation(coord, { identity: 'demo-carded', sessionId: 'demo-carded', n: 9, state: 'carded' });
    generation(coord, { identity: 'demo-degraded', sessionId: 'demo-degraded', n: 3, state: 'degraded' });
    generation(coord, { identity: 'demo-shadow', sessionId: 'demo-shadow', n: 5, state: 'active', shadowState: 'draining' });
    const fleet = await assemble(home('demo-t2', 'demo-renewing', 'demo-carded', 'demo-degraded', 'demo-shadow'), coord);
    expect(rowOf(fleet, 'demo-t2').generation).toEqual({ kind: 'live', term: 2, n: 4, ...NO_DUE });
    expect(rowOf(fleet, 'demo-renewing').generation).toEqual({ kind: 'live', term: 1, n: 9, phase: 'renewing', ...NO_DUE });
    expect(rowOf(fleet, 'demo-carded').generation).toEqual({ kind: 'live', term: 1, n: 9, phase: 'renewing', ...NO_DUE });
    expect(rowOf(fleet, 'demo-degraded').generation).toEqual({ kind: 'live', term: 1, n: 3, phase: 'degraded', ...NO_DUE });
    expect(rowOf(fleet, 'demo-shadow').generation).toEqual({ kind: 'live', term: 1, n: 5, ...NO_DUE });
  });

  it('the Overlord\'s designated body reads the identity the lane mints under, and another session reads none', async () => {
    const coord = mkCoord();
    designate(coord, 'demo-body');
    generation(coord, { identity: 'overlord', sessionId: 'demo-body', n: 12 });
    const fleet = await assemble(home('demo-body', 'demo-main'), coord);
    expect(rowOf(fleet, 'demo-body').generation).toEqual({ kind: 'live', term: 1, n: 12, ...NO_DUE });
    expect(rowOf(fleet, 'demo-main').generation).toEqual({ kind: 'none' });
  });

  it('reads the generations and the designation once per assembly, never once per session', async () => {
    const base = mkCoord();
    generation(base, { identity: 'demo-a', sessionId: 'demo-a', n: 2 });
    const { coord, calls } = counted(base);
    const fleet = await assemble(home('demo-a', 'demo-b', 'demo-c'), coord);
    expect(fleet).toHaveLength(3);
    expect(calls).toEqual({ liveGenerations: 1, designationRead: 1 });
  });

  it('a failed generations read carries unmeasured on every row, and the rest of the frame is unchanged', async () => {
    const base = mkCoord();
    generation(base, { identity: 'demo-a', sessionId: 'demo-a', n: 2 });
    const h = home('demo-a', 'demo-b');
    const good = await assemble(h, base);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const failed = await assemble(h, counted(base, { liveGenerations: () => ({ ok: false, detail: 'disk gone' }) }).coord);
      for (const id of ['demo-a', 'demo-b']) expect(rowOf(failed, id).generation).toEqual({ kind: 'unmeasured', what: 'the generations' });
      const strip = (f: FleetSession[]) => f.map(({ generation: _g, ...rest }) => rest);
      expect(strip(failed)).toEqual(strip(good));
      const threw = await assemble(h, counted(base, { liveGenerations: () => { throw new Error('locked'); } }).coord);
      for (const id of ['demo-a', 'demo-b']) expect(rowOf(threw, id).generation).toEqual({ kind: 'unmeasured', what: 'the generations' });
      expect(strip(threw)).toEqual(strip(good));
      const noDesignation = await assemble(h, counted(base, { designationRead: () => { throw new Error('locked'); } }).coord);
      for (const id of ['demo-a', 'demo-b']) expect(rowOf(noDesignation, id).generation).toEqual({ kind: 'unmeasured', what: 'the designation' });
      expect(strip(noDesignation)).toEqual(strip(good));
    } finally { warn.mockRestore(); }
  });

  it('a designation read that answers unmeasured (the real store\'s failure, it never throws) marks every row unmeasured (F3)', async () => {
    const base = mkCoord();
    generation(base, { identity: 'demo-a', sessionId: 'demo-a', n: 2 });
    const h = home('demo-a', 'demo-b');
    const good = await assemble(h, base);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const unread = await assemble(h, counted(base, { designationRead: () => ({ kind: 'unmeasured', why: 'locked' }) }).coord);
      for (const id of ['demo-a', 'demo-b']) expect(rowOf(unread, id).generation).toEqual({ kind: 'unmeasured', what: 'the designation' });
      const strip = (f: FleetSession[]) => f.map(({ generation: _g, ...rest }) => rest);
      expect(strip(unread)).toEqual(strip(good));
    } finally { warn.mockRestore(); }
  });

  it('a box with no coordination store does not say: the key is absent, and the reader answers unknown', async () => {
    const row = rowOf(await assemble(home('demo-main')), 'demo-main');
    expect(row).not.toHaveProperty('generation');
    expect(sessionGenerationOf(row)).toEqual({ kind: 'unknown' });
  });
});

describe('the wire\'s due class is TriggerClass, both ways (review 5490 F7)', () => {
  it('the two lists hold the same words, each type is the other, and the reader keeps every class and only those', () => {
    expect([...GENERATION_DUE_CLASSES].sort()).toEqual([...TRIGGER_CLASSES].sort());
    expectTypeOf<GenerationDueClass>().toEqualTypeOf<TriggerClass>();
    for (const cls of TRIGGER_CLASSES) {
      expect(sessionGenerationOf({ generation: { kind: 'live', term: 1, n: 1, due: { kind: 'due', why: 'hard-cap', cls } } }))
        .toMatchObject({ due: { kind: 'due', why: 'hard-cap', cls } });
    }
    expect(sessionGenerationOf({ generation: { kind: 'live', term: 1, n: 1, due: { kind: 'due', why: 'hard-cap', cls: 'firm' } } }))
      .toMatchObject({ due: null });
  });
});

describe('reviveFleetSession carries the generation (wave 355)', () => {
  it('round-trips each condition, leaves an absent key absent, and drops a value it cannot read without rejecting the row', async () => {
    const coord = mkCoord();
    const o = JSON.parse(JSON.stringify(rowOf(await assemble(home('demo-main'), coord), 'demo-main'))) as Record<string, unknown>;
    for (const g of [{ kind: 'live', term: 2, n: 4 }, { kind: 'live', term: 1, n: 9, phase: 'renewing' }, { kind: 'none' },
      { kind: 'unmeasured', what: 'the generations' },
      // Term 0: a first designation's row before it goes live, carried by a generation minted meanwhile (F5).
      { kind: 'live', term: 0, n: 1 },
      { kind: 'live', term: 1, n: 3, due: { kind: 'due', why: 'hard-cap', cls: 'hard' }, headroom: { kind: 'measured', fraction: 1.02, row: 'hard-cap' } },
      { kind: 'live', term: 1, n: 3, due: { kind: 'none' }, headroom: { kind: 'measured', fraction: 0.4, row: 'resumed-long' } },
      { kind: 'live', term: 1, n: 3, due: { kind: 'none' }, headroom: { kind: 'measured', fraction: 0.8, row: 'soft-ceiling' } },
      { kind: 'live', term: 1, n: 3, due: { kind: 'none' }, headroom: { kind: 'measured', fraction: 0.5, row: 'turns' } },
      { kind: 'live', term: 1, n: 3, due: { kind: 'none' }, headroom: { kind: 'measured', fraction: 0.5, row: 'two-compactions' } },
      { kind: 'live', term: 1, n: 3, due: { kind: 'unmeasured' }, headroom: { kind: 'unmeasured', why: 'context: usage stale' } },
      { kind: 'live', term: 1, n: 3, due: { kind: 'none' }, headroom: { kind: 'none' } }]) {
      expect(reviveFleetSession({ ...o, generation: g })!.generation).toEqual(g);
    }
    // A due or headroom this build cannot read is left out, and the generation is kept.
    expect(reviveFleetSession({ ...o, generation: { kind: 'live', term: 1, n: 3, due: { kind: 'due', why: 'x', cls: 'later' },
      headroom: { kind: 'measured', fraction: -1, row: 'hard-cap' } } })!.generation).toEqual({ kind: 'live', term: 1, n: 3 });
    // An event is never a headroom row, and neither are the old row names.
    for (const row of ['idle', 'wave-boundary', 'context', 'compactions']) {
      expect(reviveFleetSession({ ...o, generation: { kind: 'live', term: 1, n: 3, headroom: { kind: 'measured', fraction: 0.5, row } } })!
        .generation, row).toEqual({ kind: 'live', term: 1, n: 3 });
    }
    const { generation: _g, ...old } = o;
    expect(reviveFleetSession(old)).not.toHaveProperty('generation');
    for (const bad of [{ kind: 'live', term: -1, n: 4 }, { kind: 'live', term: 1, n: 0 }, { kind: 'live', term: 1, n: '4' }, { kind: 'live', term: 1, n: 4, phase: 'soon' },
      { kind: 'unmeasured' }, { kind: 'other' }, 'live', []]) {
      const revived = reviveFleetSession({ ...o, generation: bad });
      expect(revived, JSON.stringify(bad)).not.toBeNull();
      expect(revived, JSON.stringify(bad)).not.toHaveProperty('generation');
    }
  });
});
