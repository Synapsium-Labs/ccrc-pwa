// server/test/overlord-constitution-predecessor.test.ts
//
// The constitution's one predecessor (rebrand phase 3, PR D; spec `2026-11-29-overlord-rebrand-design.md`; note
// `docs/superpowers/programs/overlord/rebrand-phase-3-constitution.md`). The constitution's words changed, so its sha256 moved,
// and the launch row carries the file's path, not its sha, so the launch digest did not move with it. A designated Overlord that
// started before the update loaded the old file. Without a predecessor its start would read `launch-profile-unengaged`, and the
// gate would refuse at step 6 until some unrelated renewal. With one, that start reads engaged and install-behind, so the soft
// `new-install` renewal restarts it on the new words at its next break. Exactly one predecessor: any other sha still refuses.
//
// Each case walks the real composition: the sandbox verdict, the ladder's input, the gate's order, and the renewal readings and
// decider. The old sha is written out here as a literal, never read from the constant, so a constant set to the current sha or
// removed reds the predecessor's cases.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FLEET_ROLES } from '../../shared/fleetRoles.js';
import { LADDER_CAUSE_MAP } from '../../shared/overlord-ladder.js';
import type { DesignationRead, DesignationView } from '../../shared/overlord-designation.js';
import { OVERLORD_DOORS, type OverlordDoorRow } from '../src/coord/overlordDoors.js';
import { overlordGate } from '../src/coord/overlordGate.js';
import { effectiveRung } from '../src/coord/overlordLadder.js';
import { ladderConditionInputs } from '../src/coord/overlordLadderRead.js';
import type { NewestStartLoadsRead } from '../src/continuity/continuityStore.js';
import { renewalDue } from '../src/continuity/renewalDue.js';
import { overlordInstallBehindOf, startConstitutionBehindOf } from '../src/continuity/renewalReadings.js';
import { expectedSurfaceOf, sandboxVerdict } from '../src/continuity/sandboxCheck.js';
import { softRenewalMay } from '../src/continuity/softRenewal.js';
import { passFacts } from './sim/gateSets.js';
import { renewalBase, softBase } from './sim/renewalDeciderSets.js';
import { FIXTURE_OWN_LISTS, heldReport, startRow } from './sim/sandboxSets.js';

// The ladder's input reads the release's own lists, which list no build (review 3325 F4); as in `sandbox-ladder-input.test.ts`,
// the isolated fixture lists stand in for them, so only the constitution decides.
const lists = vi.hoisted(() => ({ fixture: true }));
vi.mock('../src/continuity/sandboxCheck.js', async (actual) => {
  const m = await actual<typeof import('../src/continuity/sandboxCheck.js')>();
  const { FIXTURE_OWN_LISTS: fixture } = await import('./sim/sandboxSets.js');
  return { ...m, expectedSurfaceOf: (role: Parameters<typeof m.expectedSurfaceOf>[0], own?: Parameters<typeof m.expectedSurfaceOf>[1]) =>
    m.expectedSurfaceOf(role, own ?? (lists.fixture ? fixture : undefined)) };
});
afterEach(() => { lists.fixture = true; });

/** The constitution's sha256 on main before phase 3 (ab17b98e50), written out. */
const MAIN_SHA = '18a4028e19ec73a4bfbe63917ad0288b093762c03f24a3aba0bee0187fea5ebb';
const THIRD_SHA = 'c'.repeat(64);
const FILE = path.resolve(__dirname, '../../ccd/lib/overlord-constitution.md');
const FILE_SHA = createHash('sha256').update(fs.readFileSync(FILE)).digest('hex');

const OV = 'lane-a-overlord';
const VIEW = { bound: { sessionId: OV, generation: 'g1' }, pending: null, term: 2, designatedTerm: 2, model: 'opus', accountPools: { pools: [], untagged: true },
  pastIds: [], actor: 'op', lastAttempt: null, stopsOwed: [] } as DesignationView;
const BOUND: DesignationRead = { kind: 'designated', sessionId: OV, term: 2, row: VIEW };
const e = expectedSurfaceOf('overlord', FIXTURE_OWN_LISTS)!;
const T = { kind: 'measured', value: true } as const;
const F = { kind: 'measured', value: false } as const;

/** A start whose every property holds but whose instruction file has `sha`. */
const reportOn = (sha: string) => heldReport(e, {}, { instructions: [{ type: 'Project', name: 'CLAUDE.md', inWorkspace: true, sha256: sha }] });
const newestOn = (sha: string): NewestStartLoadsRead => ({ ok: true, newest: { start: startRow({ sessionId: OV }), report: reportOn(sha), carry: { kind: 'none' } } });

/** The ladder's `launch-profile-unengaged` input for a designated body whose newest start loaded `sha`. */
function ladderInput(sha: string): 'standing' | 'lifted' | 'unmeasured' {
  const coord = {
    designationRead: () => BOUND, liveGenerations: () => ({ ok: false, detail: 'none' }), laneArmSetting: () => ({ kind: 'absent' }),
    ladderRungRead: () => ({ kind: 'absent' }), startLoadsOfNewestStart: () => newestOn(sha),
  } as unknown as Parameters<typeof ladderConditionInputs>[0]['coord'];
  return ladderConditionInputs({ coord, serverCaps: [] })['launch-profile-unengaged']();
}

/** A door the gate's step 6 reads: not a start door, no write (so steps 5 and 7 stand aside). */
const READ_DOOR = Object.values(OVERLORD_DOORS).find((d) => d.group === 'overlord' && d.ladderClass !== 'card-probe-note' && !d.write) as OverlordDoorRow;

/** The gate's verdict at that door, with the ladder composed from the input as the server composes it. */
function gateOn(sha: string) {
  const rung = effectiveRung({ operatorRung: { kind: 'set', rung: 'full' }, latches: [],
    conditions: [{ cause: 'launch-profile-unengaged', reading: ladderInput(sha) }], causeTable: LADDER_CAUSE_MAP, serverCaps: [] });
  return overlordGate(passFacts(READ_DOOR, { ladder: { kind: 'read', rung } }));
}

/** The Overlord's `installBehind` with the install itself current and the builds agreed, as the wiring composes it. */
const installBehindOn = (sha: string) => overlordInstallBehindOf(F, F, T, startConstitutionBehindOf(newestOn(sha), e));

describe('the constitution and its one predecessor (rebrand phase 3, PR D)', () => {
  it('the surface names the file as it stands, and main\'s sha before phase 3 as the one predecessor', () => {
    expect(FLEET_ROLES.overlord.launchProfile.surface?.constitutionSha256).toBe(FILE_SHA);
    expect(FLEET_ROLES.overlord.launchProfile.surface?.constitutionPredecessorSha256).toBe(MAIN_SHA);
    expect(FILE_SHA).not.toBe(MAIN_SHA);
  });

  it('the file says Overlord, never ccrc', () => {
    expect(fs.readFileSync(FILE, 'utf8')).not.toMatch(/ccrc/i);
  });

  it('a start on the current sha is engaged: the gate passes step 6, and no new-install renewal is due', () => {
    expect(sandboxVerdict(e, reportOn(FILE_SHA), { kind: 'measured', project: 'overlord' })).toMatchObject({ engaged: true });
    expect(ladderInput(FILE_SHA)).toBe('lifted');
    expect(gateOn(FILE_SHA)).not.toMatchObject({ kind: 'refuse', step: '6' });
    expect(startConstitutionBehindOf(newestOn(FILE_SHA), e)).toEqual(F);
    expect(installBehindOn(FILE_SHA)).toEqual(F);
    expect(renewalDue({ ...renewalBase('overlord'), installBehind: installBehindOn(FILE_SHA) })).toMatchObject({ due: false });
  });

  it('a start on the predecessor is engaged and install-behind: the gate passes step 6, and the soft new-install renewal is due at the next break', () => {
    const v = sandboxVerdict(e, reportOn(MAIN_SHA), { kind: 'measured', project: 'overlord' });
    expect(v.engaged).toBe(true);
    expect(v.properties.find((p) => p.property === 'instructions')).toMatchObject({ state: 'held', detail: "the constitution's predecessor" });
    expect(ladderInput(MAIN_SHA)).toBe('lifted');
    expect(gateOn(MAIN_SHA)).not.toMatchObject({ kind: 'refuse', step: '6' });
    expect(startConstitutionBehindOf(newestOn(MAIN_SHA), e)).toEqual(T);
    expect(installBehindOn(MAIN_SHA)).toEqual(T);
    const due = renewalDue({ ...renewalBase('overlord'), installBehind: installBehindOn(MAIN_SHA) });
    expect(due).toMatchObject({ due: true, why: 'new-install', cls: 'soft' });
    // A soft renewal waits for a break and starts at one (R19): no refusal window, and no new restart mechanism.
    expect(softRenewalMay({ ...softBase('overlord'), operatorQuietObservedMs: { kind: 'measured', value: 0 },
      placeHiddenObservedMs: { kind: 'measured', value: 0 } })).toEqual({ start: false, waitFor: 'no-break' });
    expect(softRenewalMay(softBase('overlord'))).toEqual({ start: true });
  });

  it('a start on any third sha is unengaged: the gate refuses at step 6, and it is not install-behind (as before phase 3)', () => {
    const v = sandboxVerdict(e, reportOn(THIRD_SHA), { kind: 'measured', project: 'overlord' });
    expect(v.engaged).toBe(false);
    expect(v.properties.find((p) => p.property === 'instructions')).toMatchObject({ state: 'failed', detail: 'the file is not the constitution' });
    expect(ladderInput(THIRD_SHA)).toBe('standing');
    expect(gateOn(THIRD_SHA)).toMatchObject({ kind: 'refuse', word: 'launch-profile-unmet', step: '6' });
    expect(startConstitutionBehindOf(newestOn(THIRD_SHA), e)).toEqual(F);
    expect(installBehindOn(THIRD_SHA)).toEqual(F);
  });

  it('the constitution reading is unmeasured when the start or its instruction files were not read', () => {
    const U = (why: string) => ({ kind: 'unmeasured', why });
    expect(startConstitutionBehindOf({ ok: false, detail: 'locked' }, e)).toEqual(U('start loads unread: locked'));
    expect(startConstitutionBehindOf({ ok: true, newest: null }, e)).toEqual(U('no start'));
    expect(startConstitutionBehindOf({ ok: true, newest: { report: null } }, e)).toEqual(U('no loads report'));
    expect(startConstitutionBehindOf({ ok: true, newest: { report: heldReport(e, {}, { instructions: 'unmeasured' }) } }, e))
      .toEqual(U('the instruction files were not read'));
  });

  it('with no predecessor, a start on main\'s old sha is a third sha', () => {
    const none = { ...e, constitutionPredecessorSha256: null };
    expect(sandboxVerdict(none, reportOn(MAIN_SHA), { kind: 'measured', project: 'overlord' }).engaged).toBe(false);
    expect(startConstitutionBehindOf(newestOn(MAIN_SHA), none)).toEqual(F);
  });
});
