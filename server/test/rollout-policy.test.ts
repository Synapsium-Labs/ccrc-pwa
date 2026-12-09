// Wave 9, Task 1 (D-9221): the rollout's decider is pure. Each test name is its guard.
import { describe, expect, it } from 'vitest';
import { isPlanKebab, MIGRATION_WAITING_WHY, ROLLOUT_HOLDS, ROLLOUT_WORDS, PILOT_UNPROVEN_WHY, MIGRATION_STARTERS, ROLLOUT_SHARE_WORDS } from '../../shared/plan.js';
import {
  putBackItemOf, pilotOf, rereadVerdict, shareRefusalVerdict, teamOutcomeOf, rolloutComplete, rolloutOrder, rolloutStep, rolloutSummaryInput, rolloutApprovalNote, rolloutDoneNote, rolloutFeed, rolloutOwnerItemInput, rolloutOwnerItemTitle, handEdited, HAND_EDITED_BOUND,
  type PilotEvidence, type RolloutFacts, type RolloutRow, type TeamOutcome, type TeamRef, type TeamShare, type TeamsRead,
} from '../src/linear/rolloutPolicy.js';
import type { MigrationFacts } from '../src/linear/migrationPolicy.js';

const row = (o: Partial<RolloutRow> & { id: number }): RolloutRow => ({
  workspaceId: 'ws-a', teamKey: 'TEAM-A', project: 'project-a', state: 'applied', startedBy: 'operator', itemId: null, reportItemId: null,
  reportDoneAt: null, putBackAskedAt: null, waitingWhy: [], ...o,
});
const ref = (teamKey: string, workspaceId = 'ws-a', project = `project-${teamKey.toLowerCase()}`): TeamRef => ({ workspaceId, teamKey, project });
const k = (t: TeamRef): string => t.teamKey;
const evidence = (o: Partial<PilotEvidence> = {}): PilotEvidence => ({
  release: { owner: 'owner-a', repo: 'repo-a' },
  ownProjects: [{ project: 'project-a', route: { workspaceId: 'ws-a', teamKey: 'TEAM-A' } }],
  persisted: null, ...o,
});
const PILOT = { workspaceId: 'ws-a', teamKey: 'TEAM-A', project: 'project-a' };
const persisted = { persisted: PILOT };

describe('pilotOf', () => {
  it('an unrelated first done row does not unlock', () => {
    const r = pilotOf(evidence(), [
      row({ id: 1, teamKey: 'TEAM-X', project: 'project-x', reportDoneAt: 5 }),
      row({ id: 2, reportDoneAt: null }),
    ]);
    expect(r.kind).toBe('adopt');
    const p = pilotOf(evidence(persisted), [
      row({ id: 1, teamKey: 'TEAM-X', project: 'project-x', reportDoneAt: 5 }),
      row({ id: 2, reportDoneAt: null }),
    ]);
    expect(p.kind).toBe('open');
  });
  it('same key in another workspace does not unlock', () => {
    const r = pilotOf(evidence(persisted), [
      row({ id: 1, reportDoneAt: null }),
      row({ id: 2, workspaceId: 'ws-b', reportDoneAt: 9 }),
    ]);
    expect(r.kind).toBe('open');
  });
  it('no release source', () => {
    expect(pilotOf(evidence({ release: null }), [])).toEqual({ kind: 'unproven', why: 'no-release-source' });
  });
  it('no own project', () => {
    expect(pilotOf(evidence({ ownProjects: [] }), [])).toEqual({ kind: 'unproven', why: 'no-own-project' });
  });
  it('two own projects on two teams', () => {
    const e = evidence({ ownProjects: [
      { project: 'project-a', route: { workspaceId: 'ws-a', teamKey: 'TEAM-A' } },
      { project: 'project-b', route: { workspaceId: 'ws-a', teamKey: 'TEAM-B' } },
    ] });
    expect(pilotOf(e, [row({ id: 1 })])).toEqual({ kind: 'unproven', why: 'contradictory' });
  });
  it('own route unresolved', () => {
    const e = evidence({ ownProjects: [{ project: 'project-a', route: 'unresolved' }] });
    expect(pilotOf(e, [row({ id: 1 })])).toEqual({ kind: 'unproven', why: 'own-route-unresolved' });
  });
  it('not reshaped yet', () => {
    expect(pilotOf(evidence(), [])).toEqual({ kind: 'unproven', why: 'not-reshaped' });
  });
  it('adopt once, then a relink holds', () => {
    expect(pilotOf(evidence(), [row({ id: 1 })])).toEqual({ kind: 'adopt', pilot: PILOT });
    const relinked = evidence({ ...persisted, ownProjects: [{ project: 'project-a', route: { workspaceId: 'ws-a', teamKey: 'TEAM-C' } }] });
    expect(pilotOf(relinked, [row({ id: 1 })])).toEqual({ kind: 'unproven', why: 'relinked' });
  });
  it('a relink before the first boot to a done unrelated team fails closed', () => {
    const e = evidence({ ownProjects: [{ project: 'project-a', route: { workspaceId: 'ws-a', teamKey: 'TEAM-X' } }] });
    const r = pilotOf(e, [
      row({ id: 1, teamKey: 'TEAM-A', project: 'project-a', reportDoneAt: null }),
      row({ id: 2, teamKey: 'TEAM-X', project: 'project-x', reportDoneAt: 7 }),
    ]);
    expect(r).toEqual({ kind: 'unproven', why: 'history-contradicts' });
  });
  it('the routed team was reshaped only from another project', () => {
    const e = evidence({ ownProjects: [{ project: 'project-a', route: { workspaceId: 'ws-a', teamKey: 'TEAM-X' } }] });
    expect(pilotOf(e, [row({ id: 1, teamKey: 'TEAM-X', project: 'project-x', reportDoneAt: 7 })])).toEqual({ kind: 'unproven', why: 'home-mismatch' });
  });
  it('a row with no recorded home is unproven, not inferred', () => {
    expect(pilotOf(evidence(), [row({ id: 1, project: null, reportDoneAt: 3 })])).toEqual({ kind: 'unproven', why: 'home-unrecorded' });
  });
  it('the pinned team\'s newest row from another project', () => {
    const r = pilotOf(evidence(persisted), [row({ id: 1 }), row({ id: 2, project: 'project-x', reportDoneAt: 4 })]);
    expect(r).toEqual({ kind: 'unproven', why: 'home-mismatch' });
  });
  it('persisted survives an unlinked project', () => {
    const none = pilotOf(evidence({ ...persisted, release: null, ownProjects: [] }), [row({ id: 1, reportDoneAt: 2 })]);
    expect(none).toEqual({ kind: 'done', pilot: PILOT, rowId: 1 });
    const unresolved = pilotOf(evidence({ ...persisted, ownProjects: [{ project: 'project-a', route: 'unresolved' }] }), [row({ id: 1 })]);
    expect(unresolved.kind).toBe('open');
  });
  it('a repeat attempt needs its own done report', () => {
    const rows = [row({ id: 1, state: 'put-back', reportDoneAt: 3 }), row({ id: 2, reportDoneAt: null })];
    expect(pilotOf(evidence(persisted), rows)).toEqual({ kind: 'open', pilot: PILOT, rowId: 2 });
    const done = [rows[0]!, row({ id: 2, reportDoneAt: 8 })];
    expect(pilotOf(evidence(persisted), done)).toEqual({ kind: 'done', pilot: PILOT, rowId: 2 });
  });
  it('reportDoneAt null is open, set is done', () => {
    expect(pilotOf(evidence(persisted), [row({ id: 1, reportDoneAt: null })]).kind).toBe('open');
    expect(pilotOf(evidence(persisted), [row({ id: 1, reportDoneAt: 1 })]).kind).toBe('done');
  });
  it('a queued Put back on the done pilot is not done', () => {
    const r = pilotOf(evidence(persisted), [row({ id: 1, reportDoneAt: 3, putBackAskedAt: 5 })]);
    expect(r).toEqual({ kind: 'reversed', pilot: PILOT, rowId: 1 });
  });
  it('a pinned team with no rows is not reshaped', () => {
    expect(pilotOf(evidence(persisted), [row({ id: 1, workspaceId: 'ws-b' })])).toEqual({ kind: 'unproven', why: 'not-reshaped' });
  });
  it('a pinned team whose newest row has no recorded home is unrecorded', () => {
    expect(pilotOf(evidence(persisted), [row({ id: 1 }), row({ id: 2, project: null })])).toEqual({ kind: 'unproven', why: 'home-unrecorded' });
  });
  it('a newest row put back or failed is reversed', () => {
    expect(pilotOf(evidence(persisted), [row({ id: 1, state: 'put-back', reportDoneAt: 1 })]).kind).toBe('reversed');
    expect(pilotOf(evidence(persisted), [row({ id: 1, state: 'failed' })]).kind).toBe('reversed');
  });
});

const share = (teamKey: string, word: TeamShare['word'], o: Partial<TeamShare> = {}, workspaceId = 'ws-a'): TeamShare =>
  ({ workspaceId, teamKey, open: 10, unmarked: 5, word, attempts: 1, retryAt: null, ...o });
const NOW = 1000;

describe('rolloutOrder', () => {
  it('pilot workspace first', () => {
    const o = rolloutOrder([ref('TEAM-A', 'ws-a'), ref('TEAM-B', 'ws-b')], [share('TEAM-A', 'measured', { unmarked: 1 }), share('TEAM-B', 'measured', { unmarked: 1 }, 'ws-b')], 'ws-b', NOW);
    expect(o.pick?.workspaceId).toBe('ws-b');
  });
  it('share ascending, too-many after', () => {
    const shares = [share('TEAM-A', 'too-many'), share('TEAM-B', 'measured', { open: 10, unmarked: 8 }), share('TEAM-C', 'measured', { open: 10, unmarked: 2 })];
    const o = rolloutOrder([ref('TEAM-A'), ref('TEAM-B'), ref('TEAM-C')], shares, 'ws-a', NOW);
    expect(o.measure).toBeNull();
    expect(o.pick?.teamKey).toBe('TEAM-C');
  });
  it('a deferred team not yet due is skipped and another ready team is measured and picked', () => {
    const shares = [share('TEAM-B', 'deferred', { retryAt: NOW + 50 }), share('TEAM-C', 'measured', { unmarked: 1 })];   // an ordinary share: 0.5 would be edited by hand and hold (D-9494)
    const o = rolloutOrder([ref('TEAM-B'), ref('TEAM-C')], shares, 'ws-a', NOW);
    expect(o.measure).toBeNull();
    expect(o.pick?.teamKey).toBe('TEAM-C');
    expect(o.waitingShare.map(k)).toEqual(['TEAM-B']);
    const unshared = rolloutOrder([ref('TEAM-B'), ref('TEAM-C')], [shares[0]!], 'ws-a', NOW);
    expect(unshared.measure?.teamKey).toBe('TEAM-C');
    expect(unshared.pick).toBeNull();
  });
  it('due again: measured before pick', () => {
    const shares = [share('TEAM-B', 'deferred', { retryAt: NOW - 1 }), share('TEAM-C', 'measured', { unmarked: 1 })];
    const o = rolloutOrder([ref('TEAM-B'), ref('TEAM-C')], shares, 'ws-a', NOW);
    expect(o.measure?.teamKey).toBe('TEAM-B');
    expect(o.pick).toBeNull();
    expect(o.waitingShare).toEqual([]);
  });
  it('an unmeasured share ranks last and is still picked', () => {
    const shares = [share('TEAM-B', 'unmeasured'), share('TEAM-C', 'too-many'), share('TEAM-D', 'measured', { unmarked: 1 })];
    let ready = [ref('TEAM-B'), ref('TEAM-C'), ref('TEAM-D')];
    const order: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const o = rolloutOrder(ready, shares, 'ws-a', NOW);
      order.push(o.pick!.teamKey);
      ready = ready.filter((t) => t.teamKey !== o.pick!.teamKey);
    }
    expect(order).toEqual(['TEAM-D', 'TEAM-C', 'TEAM-B']);
  });
  it('a workspace whose only ready team waits for its share does not hold the next', () => {
    const shares = [share('TEAM-A', 'deferred', { retryAt: NOW + 10 }), share('TEAM-B', 'measured', { unmarked: 1 }, 'ws-b')];
    const o = rolloutOrder([ref('TEAM-A', 'ws-a'), ref('TEAM-B', 'ws-b')], shares, 'ws-a', NOW);
    expect(o.pick?.workspaceId).toBe('ws-b');
    expect(o.waitingShare.map(k)).toEqual(['TEAM-A']);
  });
  it('ties by key', () => {
    const shares = [share('TEAM-C', 'measured', { unmarked: 1 }), share('TEAM-B', 'measured', { unmarked: 1 })];
    expect(rolloutOrder([ref('TEAM-C'), ref('TEAM-B')], shares, 'ws-a', NOW).pick?.teamKey).toBe('TEAM-B');
  });
  // D-9494: a measured share above HAND_EDITED_BOUND (0.2) is edited by hand and waits for every other ready team in its workspace.
  const drain = (ready: TeamRef[], shares: TeamShare[], pilotWs: string | null = 'ws-a'): string[] => {
    const order: string[] = [];
    let left = ready;
    while (left.length > 0) {
      const p = rolloutOrder(left, shares, pilotWs, NOW).pick!;
      order.push(p.teamKey);
      left = left.filter((t) => t !== p);
    }
    return order;
  };
  const at = (teamKey: string, unmarked: number, word: TeamShare['word'] = 'measured', ws = 'ws-a'): TeamShare => share(teamKey, word, { open: 10, unmarked }, ws);
  it('exactly 0.2 is not edited by hand: it ranks with the measured teams by ratio', () => {
    expect(HAND_EDITED_BOUND).toBe(0.2);
    const shares = [at('TEAM-A', 2), at('TEAM-B', 1), at('TEAM-C', 3), at('TEAM-D', 9, 'too-many')];
    expect(drain([ref('TEAM-A'), ref('TEAM-B'), ref('TEAM-C'), ref('TEAM-D')], shares)).toEqual(['TEAM-B', 'TEAM-A', 'TEAM-D', 'TEAM-C']);
  });
  it('a hand-edited team waits for a peer whose share read is deferred: in one workspace the answer is no pick and the waiting list (D-9494)', () => {
    const shares = [at('TEAM-A', 9), share('TEAM-B', 'deferred', { retryAt: NOW + 10 })];
    const o = rolloutOrder([ref('TEAM-A'), ref('TEAM-B')], shares, 'ws-a', NOW);
    expect(o.pick).toBeNull();
    expect(o.measure).toBeNull();
    expect(o.waitingShare.map((t) => t.teamKey)).toEqual(['TEAM-B']);
  });
  it('a workspace whose hand-edited head waits on a deferred peer is passed over, and the next workspace starts (D-9517)', () => {
    const shares = [at('TEAM-C', 9), share('TEAM-B', 'deferred', { retryAt: NOW + 10 }), at('TEAM-D', 1, 'measured', 'ws-b')];
    const o = rolloutOrder([ref('TEAM-B', 'ws-a'), ref('TEAM-C', 'ws-a'), ref('TEAM-D', 'ws-b')], shares, 'ws-a', NOW);
    expect(o.pick?.teamKey).toBe('TEAM-D');
    expect(o.measure).toBeNull();
    expect(o.waitingShare.map(k)).toEqual(['TEAM-B']);
  });
  it('an ordinary team is not held by a waiting peer', () => {
    const shares = [at('TEAM-A', 1), share('TEAM-B', 'deferred', { retryAt: NOW + 10 })];
    expect(rolloutOrder([ref('TEAM-A'), ref('TEAM-B')], shares, 'ws-a', NOW).pick?.teamKey).toBe('TEAM-A');
  });
  it('a share above 0.2 goes after too-many and unmeasured teams', () => {
    const shares = [at('TEAM-A', 3), at('TEAM-B', 9, 'too-many'), at('TEAM-C', 5, 'unmeasured'), at('TEAM-D', 1)];
    expect(drain([ref('TEAM-A'), ref('TEAM-B'), ref('TEAM-C'), ref('TEAM-D')], shares)).toEqual(['TEAM-D', 'TEAM-B', 'TEAM-C', 'TEAM-A']);
  });
  it('two teams above 0.2 rank by ratio, then by key', () => {
    const shares = [at('TEAM-A', 8), at('TEAM-B', 4), at('TEAM-C', 4), at('TEAM-D', 1)];
    expect(drain([ref('TEAM-A'), ref('TEAM-B'), ref('TEAM-C'), ref('TEAM-D')], shares)).toEqual(['TEAM-D', 'TEAM-B', 'TEAM-C', 'TEAM-A']);
  });
  it('the pilot workspace is still first, and a hand-edited team there goes before any team in the next workspace', () => {
    const shares = [at('TEAM-A', 9), at('TEAM-B', 0, 'measured', 'ws-b')];
    const ready = [ref('TEAM-A', 'ws-a'), ref('TEAM-B', 'ws-b')];
    expect(rolloutOrder(ready, shares, 'ws-a', NOW).pick?.teamKey).toBe('TEAM-A');
    expect(rolloutOrder(ready, shares, 'ws-b', NOW).pick?.teamKey).toBe('TEAM-B');
  });
  it('a measure still comes first, before a hand-edited team', () => {
    const o = rolloutOrder([ref('TEAM-A'), ref('TEAM-B')], [at('TEAM-A', 9)], 'ws-a', NOW);
    expect(o.measure?.teamKey).toBe('TEAM-B');
    expect(o.pick).toBeNull();
  });
  it('handEdited is true only for a measured share above the bound', () => {
    expect(handEdited(at('TEAM-A', 3))).toBe(true);
    expect(handEdited(at('TEAM-A', 2))).toBe(false);
    expect(handEdited(at('TEAM-A', 9, 'too-many'))).toBe(false);
    expect(handEdited(undefined)).toBe(false);
  });
});

// ── rolloutStep ──
const teams = (o: Partial<Exclude<TeamsRead, { unmeasurable: true }>> = {}): TeamsRead =>
  ({ ready: [], noOwner: [], ownerUnmeasured: [], unresolved: [], ...o });
const donePilot = { kind: 'done' as const, pilot: PILOT, rowId: 1 };
const facts = (o: Partial<RolloutFacts> = {}): RolloutFacts => ({
  choice: 'on', pilot: donePilot, rows: [row({ id: 1, reportDoneAt: 1 })], teams: teams({ ready: [ref('TEAM-A')] }), shares: [],
  ownerLive: () => true, summaryItemId: null, completedAt: null, collectLeft: 0, now: NOW, ...o,
});
const doneRow = (id: number, teamKey: string, o: Partial<RolloutRow> = {}): RolloutRow =>
  row({ id, teamKey, project: `project-${teamKey.toLowerCase()}`, startedBy: 'rollout', reportDoneAt: 5, ...o });

describe('rolloutStep', () => {
  it('nothing before the pilot is done', () => {
    const open = rolloutStep(facts({ pilot: { kind: 'open', pilot: PILOT, rowId: 1 }, teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B')] }) }));
    expect(open.step.kind).toBe('hold');
    expect(open.status.word).toBe('pilot-open');
    const rev = rolloutStep(facts({ pilot: { kind: 'reversed', pilot: PILOT, rowId: 1 } }));
    expect(rev.status.word).toBe('pilot-reversed');
    const un = rolloutStep(facts({ pilot: { kind: 'unproven', why: 'not-reshaped' } }));
    expect(un.status.word).toBe('pilot-unproven');
    expect(un.status.why).toBe('not-reshaped');
    const ad = rolloutStep(facts({ pilot: { kind: 'adopt', pilot: PILOT } }));
    expect(ad.step).toEqual({ kind: 'adopt-pilot', pilot: PILOT });
    // M2: the pilot's adoption is a pilot-open status with its next step named, never "measuring".
    expect(ad.status).toMatchObject({ word: 'pilot-open', team: PILOT.teamKey, next: 'adopt-pilot' });
    expect(rolloutStep(facts({ choice: 'unreadable' })).status.word).toBe('unmeasured');
    expect(rolloutStep(facts({ teams: { unmeasurable: true } })).status.word).toBe('unmeasured');
  });
  it('a team is started once the pilot is done', () => {
    const s = rolloutStep(facts({ teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B')] }), shares: [share('TEAM-B', 'measured')] }));
    expect(s.step).toEqual({ kind: 'start', team: ref('TEAM-B') });
  });
  it('an unshared team is measured first', () => {
    const s = rolloutStep(facts({ teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B')] }) }));
    expect(s.step).toEqual({ kind: 'measure', team: ref('TEAM-B') });
    expect(s.status.word).toBe('measuring');
  });
  it('after the summary, failed and put-back teams are not unresolved: the word is summarised and only the unresolved team is named (review fix round 1, F4)', () => {
    const rows = [row({ id: 1, reportDoneAt: 1 }), row({ id: 2, teamKey: 'TEAM-B', state: 'failed', startedBy: 'rollout' }), row({ id: 3, teamKey: 'TEAM-C', state: 'put-back', startedBy: 'rollout' })];
    const t = teams({ ready: [ref('TEAM-A'), ref('TEAM-B'), ref('TEAM-C')], unresolved: [{ teamKey: 'TEAM-D', why: 'no-slot' }] });
    const after = rolloutStep(facts({ rows, teams: t, summaryItemId: 5 }));
    expect(after.status).toMatchObject({ word: 'summarised', unresolved: ['TEAM-D'], summaryItemId: 5, next: null });
    // Before the summary the same facts write it, under the same resting word and no summary id.
    const before = rolloutStep(facts({ rows, teams: t, summaryItemId: null }));
    expect(before.step).toEqual({ kind: 'summarise' });
    expect(before.status).toMatchObject({ word: 'summarised', next: 'summarise', summaryItemId: null });
  });
  it('off finishes the team in flight', () => {
    const rows = [row({ id: 1, reportDoneAt: 1 }), row({ id: 2, teamKey: 'TEAM-B', startedBy: 'rollout', state: 'proposed', itemId: 40 })];
    const s = rolloutStep(facts({ choice: 'off', rows, teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B')] }) }));
    expect(s.step).toEqual({ kind: 'approve', migrationId: 2, itemId: 40 });
    const applied = [rows[0]!, row({ id: 2, teamKey: 'TEAM-B', startedBy: 'rollout', state: 'applied', reportItemId: 41 })];
    expect(rolloutStep(facts({ choice: 'off', rows: applied })).step).toEqual({ kind: 'done', migrationId: 2, itemId: 41 });
  });
  it('off starts and measures nothing, but summarises', () => {
    const s = rolloutStep(facts({ choice: 'off', teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B')] }) }));
    expect(s.step.kind).toBe('summarise');
    const held = rolloutStep(facts({ choice: 'off', summaryItemId: 9, teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B')] }) }));
    expect(held.step.kind).toBe('hold');
    expect(held.status.word).toBe('off');
  });
  it('no live owner: not measured, not picked, owner item listed, and the next ready team starts', () => {
    const s = rolloutStep(facts({
      teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-C')], noOwner: [ref('TEAM-B')] }),
      shares: [share('TEAM-C', 'measured')],
    }));
    expect(s.step).toEqual({ kind: 'start', team: ref('TEAM-C') });
    expect(s.ownerItems.map(k)).toEqual(['TEAM-B']);
  });
  it('the owner item is listed while nobody can start', () => {
    const rows = [row({ id: 1, reportDoneAt: 1 }), row({ id: 2, teamKey: 'TEAM-C', startedBy: 'rollout', state: 'approved' })];
    const f = facts({ rows, teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-C')], noOwner: [ref('TEAM-B')] }) });
    const s = rolloutStep(f);
    expect(s.ownerItems.map(k)).toEqual(['TEAM-B']);
    expect(s.step.kind).toBe('hold');
    const idle = rolloutStep(facts({ summaryItemId: 3, teams: teams({ ready: [ref('TEAM-A')], noOwner: [ref('TEAM-B')] }) }));
    expect(idle.status.word).toBe('waiting-owner');
    expect(idle.ownerItems.map(k)).toEqual(['TEAM-B']);
    expect(rolloutStep(facts({ choice: 'off', teams: teams({ ready: [ref('TEAM-A')], noOwner: [ref('TEAM-B')] }) })).ownerItems).toEqual([]);
  });
  it('a team that becomes ready during collection starts before collect', () => {
    const f = facts({ collectLeft: 2, teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B')] }), shares: [share('TEAM-B', 'measured')] });
    expect(rolloutStep(f).step.kind).toBe('start');
    expect(rolloutStep(facts({ collectLeft: 2 })).step.kind).toBe('collect');
    expect(rolloutStep(facts({ collectLeft: 0 })).step.kind).toBe('summarise');
  });
  it('failed cutover and put back teams are never started', () => {
    const rows = [row({ id: 1, reportDoneAt: 1 }), doneRow(2, 'TEAM-B', { state: 'failed' }), doneRow(3, 'TEAM-C', { state: 'put-back' })];
    const s = rolloutStep(facts({ rows, teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B'), ref('TEAM-C')] }) }));
    expect(s.step.kind).toBe('summarise');
  });
  it('a queued Put back holds every start', () => {
    const rows = [row({ id: 1, reportDoneAt: 1 }), doneRow(2, 'TEAM-B', { state: 'applied', putBackAskedAt: 99 })];
    const s = rolloutStep(facts({ rows, teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B'), ref('TEAM-C')] }), shares: [share('TEAM-C', 'measured')] }));
    expect(s.step.kind).toBe('hold');
    expect(s.status.hold).toBe('put-back-queued');
    expect(s.status.word).toBe('migrating');
  });
  it('an operator row holds by-hand', () => {
    const rows = [row({ id: 1, reportDoneAt: 1 }), row({ id: 2, teamKey: 'TEAM-B', state: 'proposed', itemId: 3 })];
    const s = rolloutStep(facts({ rows, teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B')] }) }));
    expect(s.step.kind).toBe('hold');
    expect(s.status.word).toBe('by-hand');
  });
  it('a rollout row waiting names why', () => {
    const base = (o: Partial<RolloutRow>): RolloutFacts => facts({ rows: [row({ id: 1, reportDoneAt: 1 }), doneRow(2, 'TEAM-B', { reportDoneAt: null, ...o })] });
    expect(rolloutStep({ ...base({ state: 'proposing' }), ownerLive: () => false }).status.hold).toBe('owner-missing');
    expect(rolloutStep(base({ state: 'proposing' })).status.hold).toBe('map-waiting');
    expect(rolloutStep(base({ state: 'approved', waitingWhy: ['live-programme'] })).status.hold).toBe('live-wave');
    expect(rolloutStep(base({ state: 'applied', waitingWhy: ['write-uncertain'] })).status.hold).toBe('write-uncertain');
    expect(rolloutStep(base({ state: 'applying' })).status.hold).toBe('applying');
  });
  it('a recorded problem never holds', () => {
    const rows = [row({ id: 1, reportDoneAt: 1 }), doneRow(2, 'TEAM-B', { state: 'applied', waitingWhy: ['no-state'] })];
    const s = rolloutStep(facts({ rows, teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B')] }) }));
    expect(s.step.kind).toBe('summarise');
  });
  it('the summary is raised once; complete is written once', () => {
    const rows = [row({ id: 1, reportDoneAt: 1 })];
    expect(rolloutStep(facts({ rows })).step.kind).toBe('summarise');
    expect(rolloutStep(facts({ rows, summaryItemId: 5 })).step.kind).toBe('complete');
    const after = rolloutStep(facts({ rows, summaryItemId: 5, completedAt: 7 }));
    expect(after.step.kind).toBe('hold');
    expect(after.status.word).toBe('complete');
  });
  it('a deferred team waits and the summary waits with it', () => {
    const s = rolloutStep(facts({ teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B')] }), shares: [share('TEAM-B', 'deferred', { retryAt: NOW + 5 })] }));
    expect(s.step.kind).toBe('hold');
    expect(s.status.word).toBe('waiting-share');
    expect(s.status.waitingShare).toEqual(['TEAM-B']);
  });
  const heldShares = [share('TEAM-C', 'measured', { open: 10, unmarked: 9 }), share('TEAM-B', 'deferred', { retryAt: NOW + 5 })];
  it('a non-pilot hand-edited team beside a deferred peer is the waiting-share hold, not a start (D-9517)', () => {
    const s = rolloutStep(facts({ teams: teams({ ready: [ref('TEAM-B'), ref('TEAM-C')] }), shares: heldShares }));
    expect(s.step.kind).toBe('hold');
    expect(s.status.word).toBe('waiting-share');
    expect(s.status.waitingShare).toEqual(['TEAM-B']);
  });
  it('the same hold lets an ordinary team in the next workspace start (D-9517)', () => {
    const s = rolloutStep(facts({ teams: teams({ ready: [ref('TEAM-B'), ref('TEAM-C'), ref('TEAM-D', 'ws-b')] }), shares: [...heldShares, share('TEAM-D', 'measured', { open: 10, unmarked: 1 }, 'ws-b')] }));
    expect(s.step).toEqual({ kind: 'start', team: ref('TEAM-D', 'ws-b') });
  });
  it('no summary is raised while a hand-edited team is held by a deferred peer (D-9517)', () => {
    const s = rolloutStep(facts({ rows: [row({ id: 1, reportDoneAt: 1 }), doneRow(2, 'TEAM-D')], teams: teams({ ready: [ref('TEAM-B'), ref('TEAM-C'), ref('TEAM-D')] }), shares: heldShares }));
    expect(s.step.kind).toBe('hold');
    expect(s.step.kind).not.toBe('summarise');
    expect(s.status.word).toBe('waiting-share');
  });
  it('an owner-unmeasured team is listed as unresolved and blocks completion', () => {
    const f = facts({ rows: [row({ id: 1, reportDoneAt: 1 })], teams: teams({ ready: [ref('TEAM-A')], ownerUnmeasured: [ref('TEAM-B')] }), summaryItemId: 4 });
    expect(rolloutStep(f).status.unresolved).toEqual(['TEAM-B']);
    expect(rolloutComplete(f)).toBe(false);
    expect(rolloutStep(f).step.kind).toBe('hold');
  });
  it('complete is false with a failed cutover, a put back team, a waiting owner or an unresolved team, even when unresolved is empty', () => {
    const ok = facts({ rows: [row({ id: 1, reportDoneAt: 1 }), doneRow(2, 'TEAM-B')], teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B')] }) });
    expect(rolloutComplete(ok)).toBe(true);
    const withRow = (r: RolloutRow, t: Partial<Exclude<TeamsRead, { unmeasurable: true }>> = {}): RolloutFacts =>
      facts({ rows: [row({ id: 1, reportDoneAt: 1 }), r], teams: teams({ ready: [ref('TEAM-A'), ref('TEAM-B')], ...t }) });
    expect(rolloutComplete(withRow(doneRow(2, 'TEAM-B', { state: 'failed' })))).toBe(false);
    expect(rolloutComplete(withRow(doneRow(2, 'TEAM-B', { state: 'put-back' })))).toBe(false);
    expect(rolloutComplete(withRow(doneRow(2, 'TEAM-B'), { noOwner: [ref('TEAM-C')] }))).toBe(false);
    expect(rolloutComplete(withRow(doneRow(2, 'TEAM-B'), { unresolved: [{ teamKey: 'TEAM-D', why: 'no-slot' }] }))).toBe(false);
    expect(rolloutComplete(withRow(doneRow(2, 'TEAM-B'), { ownerUnmeasured: [ref('TEAM-C')] }))).toBe(false);
    expect(rolloutComplete(withRow(doneRow(2, 'TEAM-B', { reportDoneAt: null })))).toBe(false);
    expect(rolloutComplete({ ...ok, teams: { unmeasurable: true } })).toBe(false);
    expect(rolloutComplete({ ...ok, rows: [row({ id: 1, reportDoneAt: 1 })] })).toBe(false);
  });
});

describe('completion and the lane\'s verdicts (D-9221)', () => {
  it('a migrated team counts whatever its owner\'s presence is now, the pilot included', () => {
    const f = facts({
      rows: [row({ id: 1, reportDoneAt: 1 }), doneRow(2, 'TEAM-B')],
      teams: teams({ ready: [], noOwner: [ref('TEAM-A'), ref('TEAM-B')] }),
    });
    expect(rolloutComplete(f)).toBe(true);
    expect(rolloutComplete({ ...f, teams: teams({ noOwner: [ref('TEAM-A')], ownerUnmeasured: [ref('TEAM-B')] }) })).toBe(true);
    // ... but a remaining team without an owner still blocks.
    expect(rolloutComplete({ ...f, rows: [row({ id: 1, reportDoneAt: 1 })] })).toBe(false);
  });
  it.each([
    [0, null, 'deferred', 1, NOW + 5 * 60_000], [1, null, 'deferred', 2, NOW + 15 * 60_000], [2, null, 'deferred', 3, NOW + 3_600_000],
    [0, 600, 'deferred', 1, NOW + 600_000], [0, 1, 'deferred', 1, NOW + 5 * 60_000], [3, null, 'unmeasured', 4, null], [3, 600, 'unmeasured', 4, null],
  ] as const)('shareRefusalVerdict(%i prior, retry-after %s) is %s as attempt %i', (prior, after, word, attempts, retryAt) => {
    expect(shareRefusalVerdict(prior, after, NOW)).toEqual({ word, attempts, retryAt });
  });
  it.each([
    ['closed', 1, 'closed'], ['reopened', 3, 'reopened'], ['gone', 1, 'unknown'], ['refused', 1, 'unknown'],
    ['rate', 1, null], ['rate', 2, null], ['rate', 3, 'unknown'],
  ] as const)('rereadVerdict(%s, attempt %i) is %s', (read, tries, want) => {
    expect(rereadVerdict(read, tries)).toBe(want);
  });
  it.each([
    [null, true, 'waiting-owner'], [null, false, 'unresolved'],
    [{ state: 'failed', putBackAskedAt: null, failedIssues: 0 }, false, 'failed-cutover'],
    [{ state: 'put-back', putBackAskedAt: null, failedIssues: 0 }, false, 'put-back'],
    [{ state: 'applied', putBackAskedAt: 5, failedIssues: 0 }, false, 'put-back'],
    [{ state: 'applied', putBackAskedAt: null, failedIssues: 2 }, false, 'migrated-with-failures'],
    [{ state: 'applied', putBackAskedAt: null, failedIssues: 0 }, false, 'migrated'],
    [{ state: 'proposing', putBackAskedAt: null, failedIssues: 0 }, false, 'unresolved'],
  ] as const)('teamOutcomeOf(%j, waits %s) is %s', (r, waits, want) => {
    expect(teamOutcomeOf(r, waits)).toBe(want);
  });
});

describe('words', () => {
  it('every new word is a plan kebab word', () => {
    for (const w of [...ROLLOUT_WORDS, ...ROLLOUT_HOLDS, ...PILOT_UNPROVEN_WHY, ...MIGRATION_STARTERS, ...ROLLOUT_SHARE_WORDS, ...MIGRATION_WAITING_WHY]) expect(isPlanKebab(w)).toBe(true);
  });
  it('the owner item title names the team and its project (review fix round 1, F3)', () => {
    expect(rolloutOwnerItemTitle('TEAMB', 'project-b')).toBe('Name a Linear owner so the rollout can migrate team TEAMB (project project-b)');
    expect(rolloutOwnerItemInput('TEAMB', 'project-b', []).title).toBe(rolloutOwnerItemTitle('TEAMB', 'project-b'));
  });
});

const outcome = (teamKey: string, o: Partial<TeamOutcome>): TeamOutcome => ({
  teamKey, workspaceId: 'ws-a', migrationId: 1, reportItemId: null, putBackItemId: null, outcome: 'migrated', startedBy: 'rollout', pilot: false, handEdited: false,
  failed: [], failure: null, reopened: [], unknown: [], moved: 3, left: 1, skipped: 0, rateLimited: false, ...o,
});

describe('rolloutSummaryInput', () => {
  it('counts each outcome in its title and lists each team', () => {
    const input = rolloutSummaryInput([
      outcome('TEAM-A', { pilot: true, startedBy: 'operator' }),
      outcome('TEAM-B', {}),
      outcome('TEAM-C', { outcome: 'migrated-with-failures', failed: [{ identifier: 'TEAM-C-4', word: 'rejected' }], reopened: ['TEAM-C-7'], rateLimited: true }),
      outcome('TEAM-D', { outcome: 'failed-cutover', failure: { word: 'no-state', object: 'epic' } }),
      outcome('TEAM-E', { outcome: 'put-back' }),
      outcome('TEAM-F', { outcome: 'waiting-owner', migrationId: null }),
      outcome('TEAM-G', { outcome: 'unresolved', migrationId: null }),
    ]);
    expect(input.title).toBe('Linear rollout summary: 2 migrated, 1 migrated with issue failures, 1 failed cutover, 1 put back, 1 waiting for an owner, 1 unresolved');
    expect(input.kind).toBe('do');
    expect(input.action).toBeNull();
    expect(input.program).toBe('linear-sync');
    expect(input.how.some((l) => l.startsWith('TEAM-C:') && l.includes('TEAM-C-4') && l.includes('TEAM-C-7'))).toBe(true);
    expect(input.how.some((l) => l.startsWith('TEAM-D:') && l.includes('no-state'))).toBe(true);
    // M3: `moved` counts moves people made since the apply, and the line says so.
    expect(input.how.find((l) => l.startsWith('TEAM-B:'))).toContain('3 moved since by hand');
  });
  it('a team whose Put back is admitted now links its report item; every other line has no Put back (review fix round 1, F5)', () => {
    const input = rolloutSummaryInput([
      outcome('TEAM-B', { reportItemId: 7, putBackItemId: 7 }),
      outcome('TEAM-C', { outcome: 'put-back', reportItemId: 8 }),
      outcome('TEAM-D', { reportItemId: 9 }),
    ]);
    expect(input.how.find((l) => l.startsWith('TEAM-B:'))).toContain('Put back from item 7');
    for (const t of ['TEAM-C', 'TEAM-D']) expect(input.how.find((l) => l.startsWith(`${t}:`))).not.toContain('Put back');
  });
  it('a hand-edited team line says so, after the pilot part, and no other line does (D-9494)', () => {
    const input = rolloutSummaryInput([outcome('TEAM-A', { pilot: true, handEdited: true }), outcome('TEAM-B', {})]);
    const a = input.how.find((l) => l.startsWith('TEAM-A:'))!;
    expect(a).toContain('the pilot; edited by hand');
    expect(input.how.find((l) => l.startsWith('TEAM-B:'))).not.toContain('edited by hand');
  });
  it('putBackItemOf: the report item only while Put back admits the row now (review fix round 1, F5)', () => {
    const m = (o: Partial<MigrationFacts> & { id: number }): MigrationFacts => ({
      workspaceId: 'ws-a', teamKey: 'TEAM-B', state: 'applied', appliedAt: 1, putBackAt: null, reportDoneAt: 1, itemId: 3, reportItemId: 7, createdAt: 1, updatedAt: 1,
      putBackAskedAt: null, startedBy: 'rollout', ...o,
    });
    const eligible = m({ id: 2 });
    expect(putBackItemOf(eligible, [eligible])).toBe(7);
    expect(putBackItemOf(m({ id: 2, state: 'failed', reportDoneAt: null }), [])).toBe(7);
    const putBack = m({ id: 2, state: 'put-back' });
    expect(putBackItemOf(putBack, [putBack])).toBeNull();
    const asked = m({ id: 2, putBackAskedAt: 5 });
    expect(putBackItemOf(asked, [asked])).toBeNull();
    expect(putBackItemOf(eligible, [eligible, m({ id: 3, state: 'approved', reportItemId: null })])).toBeNull();
    expect(putBackItemOf(m({ id: 2, reportItemId: null }), [])).toBeNull();
  });
  it('notes and the feed line say what happened', () => {
    const c = { created: 1, moved: 2, closed: 3, left: 4, skipped: 0 };
    expect(rolloutApprovalNote(c)).toContain('1 to create');
    expect(rolloutDoneNote(c)).toContain('2 moved');
    expect(rolloutFeed('start', 'TEAM-A', 'migration 4')).toBe('rollout start TEAM-A: migration 4');
  });
});

describe('one copy of the team comparison and the newest pick (final review M6)', () => {
  // Keyed on the parse (`scan/symbols.ts`), not on the file's text: the ARCH-06 ratchet takes no new literal source pin.
  it('the lane imports sameTeam and newest from the policy and defines neither', async () => {
    const { parsedFile } = await import('./scan/symbols.js');
    const lane = parsedFile('server/src/linear/rollout.ts');
    const fromPolicy = lane.imports.filter((e) => e.specifier === './rolloutPolicy.js').flatMap((e) => e.names);
    expect(fromPolicy).toEqual(expect.arrayContaining(['sameTeam', 'newest']));
    const declared = [...lane.symbols.map((s) => s.name.split('.').pop()), ...lane.bindings.map((b) => b.name)];
    expect(declared).not.toContain('sameTeam');
    expect(declared).not.toContain('newest');
    // The newest pick was once a hand-rolled fold over the rows; the lane now folds nothing.
    expect(lane.calls.filter((c) => c.name === 'reduce')).toEqual([]);
  });
});
