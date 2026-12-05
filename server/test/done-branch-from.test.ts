// The done branch's resolver, pinned (collaboration 6.1 A, the produced clock; plan 2026-12-05-overlord-collab-produced-clock,
// Task 6a, C11). The first block is a CHARACTERIZATION of `resolveDoneBranch` through a fixture registry: it was green on
// `main` before the pure part was pulled out as `doneBranchFrom`, and it stays green unchanged after. The second block asks
// `doneBranchFrom` directly, as the produced lane does, from rows it already holds.
import { describe, it, expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { doneBranchFrom, doneRunOf, resolveDoneBranch } from '../src/coord/fingerprint.js';
import { readRegistryMeasured } from '../src/registry.js';
import type { SessionRecord } from '../src/registry.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const PROJECT = 'demo';
const ID = 'demo-quiet-mesa';

const seedRow = (home: string, id: string, over: Record<string, string | null> = {}): void => {
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const fields: Record<string, string | null> = {
    wrapper: 'claude', project: PROJECT, workdir: `/w/${id}`, uuid: `u-${id}`, started: '1',
    workspace: id, branch: `ws/${id}`, base: 'origin/main', ...over,
  };
  for (const [k, v] of Object.entries(fields)) if (v !== null) writeFileSync(path.join(reg, `${id}.${k}`), v);
};

function rig() {
  const home = mkTmp('ccrc-done-branch-from-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  return { home, deps: testDeps(home) };
}

const run = (over: Record<string, unknown> = {}) => ({ sessionId: ID, project: PROJECT, branch: 'feat/row', ...over });

describe('resolveDoneBranch: what main answered, pinned before the extraction', () => {
  it('an in-place run answers its recorded branch with its own provenance, and reads no registry', async () => {
    const b = rig();
    expect(await resolveDoneBranch(b.deps, run({ inPlace: true })))
      .toEqual({ ok: true, branch: 'feat/row', provenance: ' — the in-place run\'s recorded branch', project: null });
    const dark = { ...b.deps, io: { ...b.deps.io, readdir: async () => null } as typeof b.deps.io };
    expect(await resolveDoneBranch(dark, run({ inPlace: true }))).toMatchObject({ ok: true, branch: 'feat/row' });
  });

  it('an in-place run with no branch is branch-unmeasurable', async () => {
    const b = rig();
    expect(await resolveDoneBranch(b.deps, run({ inPlace: true, branch: '' })))
      .toMatchObject({ ok: false, code: 'branch-unmeasurable', detail: expect.stringContaining('in-place run records no branch') });
  });

  it('a non-registry id is refused tip-unmeasurable before any read', async () => {
    const b = rig();
    expect(await resolveDoneBranch(b.deps, run({ sessionId: '../x' })))
      .toEqual({ ok: false, code: 'tip-unmeasurable', detail: 'the run\'s session id is not a registry id: it is refused, never read' });
  });

  it('a listed row with a branch answers the registry\'s branch, its project, and no provenance', async () => {
    const b = rig();
    seedRow(b.home, ID);
    expect(await resolveDoneBranch(b.deps, run())).toEqual({ ok: true, branch: `ws/${ID}`, provenance: '', project: PROJECT });
  });

  it('a listed row with no branch is branch-unmeasurable, naming the frozen column', async () => {
    const b = rig();
    seedRow(b.home, ID, { branch: null });
    const r = await resolveDoneBranch(b.deps, run());
    expect(r).toMatchObject({ ok: false, code: 'branch-unmeasurable' });
    expect(r.ok ? '' : r.detail).toContain(`the registry row for ${ID} names no branch at all`);
    expect(r.ok ? '' : r.detail).toContain('frozen at dispatch time');
  });

  it('a listed row with an empty branch file is branch-unmeasurable, the empty sentence', async () => {
    const b = rig();
    seedRow(b.home, ID, { branch: '' });
    const r = await resolveDoneBranch(b.deps, run());
    expect(r).toMatchObject({ ok: false, code: 'branch-unmeasurable' });
    expect(r.ok ? '' : r.detail).toContain('branch file is empty');
  });

  it('no row at all falls back to the run row\'s branch, with its provenance and no project', async () => {
    const b = rig();
    expect(await resolveDoneBranch(b.deps, run()))
      .toEqual({ ok: true, branch: 'feat/row', provenance: ' — from the run row, which predates any rename', project: null });
  });

  it('a listed row whose identity is unmeasured is tip-unmeasurable', async () => {
    const b = rig();
    seedRow(b.home, ID, { uuid: null });
    mkdirSync(path.join(b.home, '.cc-sessions', `${ID}.uuid`));   // listed, and its bytes cannot be read: unmeasured, not absent
    const r = await resolveDoneBranch(b.deps, run());
    expect(r).toMatchObject({ ok: false, code: 'tip-unmeasurable' });
    expect(r.ok ? '' : r.detail).toContain('its identity could not be measured');
  });

  it('an unlisted registry is tip-unmeasurable', async () => {
    const b = rig();
    const dark = { ...b.deps, io: { ...b.deps.io, readdir: async () => null } as typeof b.deps.io };
    expect(await resolveDoneBranch(dark, run()))
      .toEqual({ ok: false, code: 'tip-unmeasurable', detail: 'the registry directory could not be listed — transient, not a fact about this run' });
  });
});

describe('doneBranchFrom: the same answers from rows already read', () => {
  const recordsOf = async (b: ReturnType<typeof rig>): Promise<readonly SessionRecord[]> => {
    const read = await readRegistryMeasured(b.deps.io, b.deps.cfg);
    return read.listed ? read.records : [];
  };

  it('answers what resolveDoneBranch answers for a listed row, with and without a branch, and for no row', async () => {
    const b = rig();
    seedRow(b.home, ID);
    seedRow(b.home, 'demo-nobranch', { branch: null });
    const records = await recordsOf(b);
    for (const sessionId of [ID, 'demo-nobranch', 'demo-absent']) {
      const r = run({ sessionId });
      expect(doneBranchFrom(r as never, { listed: true, records })).toEqual(await resolveDoneBranch(b.deps, r as never));
    }
  });

  it('an unlisted registry is tip-unmeasurable', () => {
    expect(doneBranchFrom(run() as never, { listed: false, records: [] })).toMatchObject({ ok: false, code: 'tip-unmeasurable' });
  });

  it('a non-registry id is refused though rows were handed in', () => {
    expect(doneBranchFrom(run({ sessionId: '../x' }) as never, { listed: true, records: [] })).toMatchObject({ ok: false, code: 'tip-unmeasurable' });
  });

  it('the lane\'s call: a run row with no branch, a listed row answers its branch; no row answers the empty fallback', async () => {
    const b = rig();
    seedRow(b.home, ID);
    const records = await recordsOf(b);
    expect(doneBranchFrom(doneRunOf({ sessionId: ID, project: PROJECT, branch: null }), { listed: true, records }))
      .toMatchObject({ ok: true, branch: `ws/${ID}`, project: PROJECT });
    expect(doneBranchFrom(doneRunOf({ sessionId: 'demo-absent', project: PROJECT, branch: null }), { listed: true, records }))
      .toMatchObject({ ok: true, branch: '', project: null });
  });
});
