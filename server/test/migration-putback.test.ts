// D-8186 (Linear hierarchy plan, Task 7.4): the report and put back. Put back runs from the move record alone: the ccrc half first
// (the records dropped "put back"), then each issue restored and each created initiative and project canceled.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adoptIssueBindingInTx, applyPlanChanges, NO_PLAN_CHANGES, type NewTicket, type PlanChanges } from '../src/coord/planStore.js';
import { cleanMigRigs, DIRECTORY, entry, fail, leaf, migRig, OWNER, SLUG, T, U, type MigRig } from './migrationRig.js';
import { seedSlot, WS } from './linearProxyRig.js';
import { tx } from '../src/coord/tx.js';
import { PUT_BACK_ISSUES_PER_TICK } from '../src/linear/migration.js';

afterEach(() => { vi.restoreAllMocks(); cleanMigRigs(); });

const changes = (over: Partial<PlanChanges>): PlanChanges => ({ ...NO_PLAN_CHANGES(), ...over });
const STRUCTURE = { epics: [{ programme: 'prog-b', epics: [{ key: 'eb', title: 'Epic B', summary: 'S', project: 'project-a', waves: [] as number[], checkpoints: [{ key: 'cb', title: 'Checkpoint B', kind: 'acceptance' as const }] }] }] };
const B_LEAF = (n: number, key: string) => leaf(n, key, { programme: 'prog-b', epic: 'eb', checkpoint: 'cb' });
const reportItem = (r: MigRig, id: number): number => r.plan.migrationById(id)!.reportItemId!;
async function putBack(r: MigRig, id: number): Promise<void> {
  expect(r.mig.act(reportItem(r, id), id, 'put-back', null)).toEqual({ ok: true });
  await r.until(() => r.stateOf(id) === 'put-back', 30);
  expect(r.stateOf(id)).toBe('put-back');
}
const putBackAsks = (r: MigRig) => r.asks.filter((a) => a.pass === 'put-back');

describe('the migration report and put back (D-8186)', () => {
  it('the report counts skipped issues', async () => {
    const r = await migRig();
    r.addIssue(1); r.addIssue(2); r.addIssue(3);
    const id = await r.approved([leaf(1, 'k1'), leaf(2, 'k2'), entry(3, 'stale')]);
    r.issues.get(U(102))!.title = 'Changed by a person';
    await r.until(() => r.stateOf(id) === 'applied');
    const m = r.plan.migrationById(id)!;
    expect(m.report!.skipped).toEqual(['AAA-2']);
    const item = r.db.prepare('SELECT title, why FROM operator_items WHERE id = ?').get(m.reportItemId!) as { title: string; why: string };
    expect(item.title).toContain('team AAA');
    expect(item.why).toContain('1 moved');
    expect(item.why).toContain('1 closed');
    expect(item.why).toContain('1 skipped as changed');
  });

  it('put back reverses every move and cancels created objects', async () => {
    const r = await migRig();
    r.addProgramme('prog-b', 'done');
    r.addIssue(1); r.addIssue(2);
    const id = await r.applied([B_LEAF(1, 'k1'), entry(2, 'stale')], STRUCTURE);
    const tid = r.plan.planOf('prog-b').epics[0]!.tickets[0]!.id;
    expect(r.issues.get(U(101))!.projectId).not.toBeNull();
    expect(r.issues.get(U(102))!.stateType).toBe('canceled');
    await putBack(r, id);
    expect(r.issues.get(U(101))).toMatchObject({ projectId: null, milestoneId: null, stateType: 'unstarted', title: 'Issue 1', description: 'Body 1', teamKey: 'AAA' });
    expect(r.issues.get(U(102))!.stateType).toBe('unstarted');   // the closed issue is open again
    const epic = r.plan.planOf('prog-b').epics[0]!;
    expect(epic).toMatchObject({ state: 'dropped' });
    expect(epic.putBackAt).not.toBeNull();
    expect(epic.checkpoints[0]!.putBackAt).not.toBeNull();
    expect(r.plan.ticketById(tid)).toMatchObject({ state: 'dropped' });
    expect(r.plan.ticketById(tid)!.putBackAt).not.toBeNull();
    const moves = r.plan.movesOf(id);
    expect(moves.filter((m) => m.kind !== 'checkpoint').every((m) => m.revertedAt !== null)).toBe(true);
    expect(r.plan.migrationById(id)).toMatchObject({ state: 'put-back' });
    expect(r.plan.migrationById(id)!.putBackAt).not.toBeNull();
  });

  it('an issue moved since is listed, not touched', async () => {
    const r = await migRig();
    r.addIssue(1); r.addIssue(2);
    const id = await r.applied([leaf(1, 'k1'), leaf(2, 'k2')]);
    r.issues.get(U(101))!.title = 'Renamed by a person after the migration';
    await putBack(r, id);
    expect(r.issues.get(U(101))!.title).toBe('Renamed by a person after the migration');
    expect(r.issues.get(U(101))!.projectId).not.toBeNull();  // untouched, still in ccrc's project
    expect(putBackAsks(r).filter((a) => a.op === 'issueUpdate' && a.input['id'] === U(101))).toHaveLength(0);
    expect(r.issues.get(U(102))).toMatchObject({ projectId: null, title: 'Issue 2' });
    expect(r.plan.migrationById(id)!.report!.movedSince).toEqual(['AAA-1']);
  });

  it("D-9537: put back writes nothing to a finished issue whose state the close left: a person's later edit stays", async () => {
    const r = await migRig();
    r.db.prepare("UPDATE project_linking SET ticketDone = 'leave' WHERE project = 'project-a'").run();
    r.addIssue(1);
    const id = await r.applied([entry(1, 'finished', { pr: 'org-a/repo-a#12' })]);
    r.issues.get(U(101))!.title = 'Renamed by a person after the migration';
    const from = r.asks.length;
    await putBack(r, id);
    expect(r.asks.slice(from).filter((a) => a.op === 'issueOwned')).toEqual([]);   // not even read
    expect(putBackAsks(r).filter((a) => a.op === 'issueUpdate')).toEqual([]);
    expect(r.issues.get(U(101))!.title).toBe('Renamed by a person after the migration');
    expect(r.plan.movesOf(id).every((m) => m.revertedAt !== null)).toBe(true);
    expect(r.plan.migrationById(id)!.report!.movedSince).toEqual([]);
  });

  it('put back after the next migration started is refused', async () => {
    const r = await migRig();
    r.addIssue(1);
    const id = await r.applied([leaf(1, 'k1')]);
    r.plan.insertMigration({ workspaceId: WS.a.id, teamKey: 'AAA', project: 'project-a', now: r.t.now });
    expect(r.mig.act(reportItem(r, id), id, 'put-back', null)).toMatchObject({ ok: false, word: 'migration-in-flight' });
    expect(r.plan.migrationById(id)!.putBackAskedAt).toBeNull();
    await r.tick();
    expect(r.stateOf(id)).toBe('applied');
    expect(putBackAsks(r)).toHaveLength(0);
  });

  it("after put back, the next sync pass writes nothing to an adopted issue", async () => {
    const r = await migRig();
    r.addIssue(1);
    const id = await r.applied([leaf(1, 'k1')]);
    await putBack(r, id);
    r.asks.length = 0;
    r.plan.markSyncDue(SLUG, r.t.now);
    await r.sync.passFor(SLUG, r.t.now + 60_000);
    r.t.now += 60_000;
    await r.sync.passFor(SLUG, r.t.now + 60_000);
    expect(r.asks.filter((a) => /^(issue)(Update|Create|Comment|Link)/.test(a.op))).toEqual([]);
    expect(r.issues.get(U(101))).toMatchObject({ projectId: null, title: 'Issue 1', description: 'Body 1' });
  });

  it('put back cancels the projects and initiatives the executor created, from their move rows', async () => {
    const r = await migRig();
    r.addProgramme('prog-b', 'done');
    r.addIssue(1);
    const id = await r.applied([B_LEAF(1, 'k1')], STRUCTURE);
    const moves = r.plan.movesOf(id);
    const prog = moves.find((m) => m.kind === 'programme')!;
    const epic = moves.find((m) => m.kind === 'epic')!;
    r.asks.length = 0;
    await putBack(r, id);
    const proj = putBackAsks(r).filter((a) => a.op === 'projectUpdate');
    expect(proj).toHaveLength(1);
    expect(proj[0]).toMatchObject({ target: epic.linearId, lane: 'migration', input: { id: epic.linearId, statusId: U(34) } });
    // the initiative is canceled by put back itself, with the plan's end recorded (see the next test)
    expect(putBackAsks(r).filter((a) => a.op === 'initiativeUpdate')).toEqual([
      expect.objectContaining({ target: prog.linearId, lane: 'migration', input: { id: prog.linearId, status: 'Canceled' } }),
    ]);
    expect(prog.linearId).not.toBeNull();
  });

  it("put back records the programme's plan end and cancels its initiative, and the sync never writes it again", async () => {
    const r = await migRig();
    r.addProgramme('prog-b', 'done');
    r.addIssue(1);
    const id = await r.applied([B_LEAF(1, 'k1')], STRUCTURE);
    expect(r.plan.planEndOf('prog-b')).toBeNull();
    r.asks.length = 0;
    await putBack(r, id);
    expect(r.plan.planEndOf('prog-b')).toMatchObject({ outcome: 'abandoned', why: 'put back' });
    expect(r.asks.filter((a) => a.op === 'initiativeUpdate' && a.pass === 'put-back')).toHaveLength(1);
    r.asks.length = 0;
    await r.sync.passFor('prog-b', r.t.now + 60_000);
    await r.sync.passFor('prog-b', r.t.now + 60_000);
    expect(r.asks.filter((a) => a.op === 'initiativeUpdate')).toEqual([]);
  });

  it('put back leaves a programme its coordinator has since taken over: its own plan put after the apply (review 2892 F1)', async () => {
    const r = await migRig();
    r.addProgramme('prog-b', 'done');
    r.addIssue(1);
    const id = await r.applied([B_LEAF(1, 'k1')], STRUCTURE);
    expect(r.plan.planOf('prog-b').planBy).toBe('ccrc-migration');
    // the programme's coordinator puts its plan (the write `plan put` makes), adding an epic of its own
    applyPlanChanges(r.db, 'prog-b', changes({
      epics: { insert: [{ key: 'ez', project: 'project-a', waves: [2], ordinal: 1, title: 'Their own epic', summary: 'S' }], update: [], drop: [] },
    }), 'coord-b', r.t.now, null);
    expect(r.plan.planOf('prog-b').planBy).toBe('coord-b');
    r.asks.length = 0;
    await putBack(r, id);
    expect(r.plan.migrationById(id)!.state).toBe('put-back');
    expect(r.plan.planEndOf('prog-b')).toBeNull();
    expect(r.asks.filter((a) => a.op === 'initiativeUpdate' && a.pass === 'put-back')).toEqual([]);
    expect(r.plan.planOf('prog-b').epics.find((e) => e.key === 'ez')).toMatchObject({ putBackAt: null });
  });

  it('put back keeps an issue found moved since when a later read of the same tick is refused (review 2892 F2)', async () => {
    const r = await migRig();
    r.addIssue(1); r.addIssue(2);
    const id = await r.applied([leaf(1, 'k1'), leaf(2, 'k2')]);
    r.issues.get(U(102))!.title = 'Renamed by a person after the migration';   // the last move, handled first
    r.override.current = (ask) => (ask.op === 'issueOwned' && ask.input['id'] === U(101) ? fail('unreachable') : undefined);
    expect(r.mig.act(reportItem(r, id), id, 'put-back', null)).toEqual({ ok: true });
    await r.tick();
    r.override.current = null;
    await r.until(() => r.stateOf(id) === 'put-back', 20);
    expect(r.stateOf(id)).toBe('put-back');
    expect(r.plan.migrationById(id)!.report!.movedSince).toEqual(['AAA-2']);
  });

  it('F5b: a restore Linear refuses for good, the read still showing the moved value, is given up on and listed; put back finishes and goes on to the next row', async () => {
    const r = await migRig();
    r.addIssue(1); r.addIssue(2);
    const id = await r.applied([leaf(1, 'k1'), leaf(2, 'k2')]);
    r.override.current = (ask) => (ask.pass === 'put-back' && ask.op === 'issueUpdate' && ask.input['id'] === U(102) ? fail('linear-invalid') : undefined);   // the last move, handled first
    await putBack(r, id);
    const m = r.plan.migrationById(id)!;
    expect(m.state).toBe('put-back');
    expect(m.report!.putBackFailed).toEqual([expect.objectContaining({ identifier: 'AAA-2', word: 'linear-invalid' })]);
    expect(r.issues.get(U(102))!.projectId).not.toBeNull();                                  // left as the migration moved it
    expect(r.issues.get(U(101))).toMatchObject({ projectId: null, title: 'Issue 1' });         // the next row was put back
    expect(putBackAsks(r).filter((a) => a.op === 'issueUpdate' && a.input['id'] === U(102))).toHaveLength(1);   // never sent again
    expect(r.plan.movesOf(id).filter((x) => x.kind === 'issue').every((x) => x.revertedAt !== null)).toBe(true);
    expect(r.mig.view(id)!.report!.putBackFailed).toHaveLength(1);
  });

  it('F5b: a restore refused for good whose read shows the restored value is reverted, not listed', async () => {
    const r = await migRig();
    r.addIssue(1); r.addIssue(2);
    const id = await r.applied([leaf(1, 'k1'), leaf(2, 'k2')]);
    r.override.current = (ask) => {
      if (ask.pass === 'put-back' && ask.op === 'issueUpdate' && ask.input['id'] === U(102)) {
        Object.assign(r.issues.get(U(102))!, { projectId: null, milestoneId: null, title: 'Issue 2', description: 'Body 2' });   // it had landed
        return fail('linear-invalid');
      }
      return undefined;
    };
    await putBack(r, id);
    const m = r.plan.migrationById(id)!;
    expect(m.report!.putBackFailed ?? []).toEqual([]);
    expect(m.report!.movedSince).toEqual([]);
    expect(r.plan.movesOf(id).filter((x) => x.kind === 'issue').every((x) => x.revertedAt !== null)).toBe(true);
  });

  it('F5b: an unknown answer (maybe sent) is tried again, never given up on', async () => {
    const r = await migRig();
    r.addIssue(1);
    const id = await r.applied([leaf(1, 'k1')]);
    let n = 0;
    r.override.current = (ask) => (ask.pass === 'put-back' && ask.op === 'issueUpdate' && (n += 1) <= 3 ? fail('timeout', true) : undefined);
    await putBack(r, id);
    expect(n).toBeGreaterThan(3);
    expect(r.plan.migrationById(id)!.report!.putBackFailed ?? []).toEqual([]);
    expect(r.issues.get(U(101))).toMatchObject({ projectId: null, title: 'Issue 1' });
  });

  it('put back drops the ticket of a move row that never applied, as well as the applied ones (security review)', async () => {
    const r = await migRig();
    r.addIssue(1);
    const id = await r.applied([leaf(1, 'k1')]);
    const row = r.plan.movesOf(id).find((x) => x.kind === 'issue')!;
    r.db.prepare('UPDATE linear_migration_moves SET appliedAt = NULL WHERE id = ?').run(row.id);
    await putBack(r, id);
    const ticket = r.plan.planOf(SLUG).epics.flatMap((e) => e.tickets).find((t) => t.id === row.after['ticketId']);
    expect(ticket?.putBackAt).not.toBeNull();
  });

  // Review fix round 1, task 5 (D-9222): a Put back whose restored team is gone from a readable slot, or whose state type is not listed.
  const TEAM_B = [{ id: 'bbbbbbbb-1111-4000-8000-00000000000b', key: 'BBB', name: 'Team B' }];
  // The first read of a row succeeds (it reaches the step); the fresh read after the step's answer is the one that cannot be read.
  const unreachable = (r: MigRig) => {
    let reads = 0;
    r.override.current = (ask) => (ask.op === 'issueOwned' && (reads += 1) % 2 === 0 ? fail('unreachable') : undefined);
  };

  it('task 5: the restored team measurably gone from a readable slot, the fresh read showing the moved value, is listed team-gone and Put back finishes', async () => {
    const r = await migRig();
    r.addIssue(1); r.addIssue(2);
    const id = await r.applied([leaf(1, 'k1'), leaf(2, 'k2')]);
    await seedSlot(r.ccrcDir, 'a', { teams: TEAM_B });
    await putBack(r, id);
    const m = r.plan.migrationById(id)!;
    expect(m.report!.putBackFailed).toEqual([expect.objectContaining({ identifier: 'AAA-2', word: 'team-gone' }), expect.objectContaining({ identifier: 'AAA-1', word: 'team-gone' })]);
    expect(putBackAsks(r).filter((a) => a.op === 'issueUpdate')).toHaveLength(0);          // nothing was sent to Linear
    expect(r.issues.get(U(101))!.projectId).not.toBeNull();                                  // left as the migration moved it
    expect(r.plan.movesOf(id).filter((x) => x.kind === 'issue').every((x) => x.revertedAt !== null)).toBe(true);
  });

  it('task 5: the same with an unreadable fresh read holds the row, listing nothing, and tries again', async () => {
    const r = await migRig();
    r.addIssue(1);
    const id = await r.applied([leaf(1, 'k1')]);
    await seedSlot(r.ccrcDir, 'a', { teams: TEAM_B });
    unreachable(r);
    expect(r.mig.act(reportItem(r, id), id, 'put-back', null)).toEqual({ ok: true });
    await r.until(() => r.stateOf(id) === 'put-back', 6);
    expect(r.stateOf(id)).not.toBe('put-back');
    expect(r.plan.migrationById(id)!.report!.putBackFailed ?? []).toEqual([]);
    expect(r.plan.movesOf(id).filter((x) => x.kind === 'issue').every((x) => x.revertedAt === null)).toBe(true);
    r.override.current = null;                                                                // readable again: it is given up on
    await r.until(() => r.stateOf(id) === 'put-back', 6);
    expect(r.plan.migrationById(id)!.report!.putBackFailed).toEqual([expect.objectContaining({ identifier: 'AAA-1', word: 'team-gone' })]);
  });

  it('task 5: an empty team list is unmeasured, not a team gone: the row holds', async () => {
    const r = await migRig();
    r.addIssue(1);
    const id = await r.applied([leaf(1, 'k1')]);
    await seedSlot(r.ccrcDir, 'a', { teams: [] });
    expect(r.mig.act(reportItem(r, id), id, 'put-back', null)).toEqual({ ok: true });
    await r.until(() => r.stateOf(id) === 'put-back', 6);
    expect(r.stateOf(id)).not.toBe('put-back');
    expect(putBackAsks(r).filter((a) => a.op === 'issueUpdate')).toHaveLength(0);
    expect(r.plan.migrationById(id)!.report!.putBackFailed ?? []).toEqual([]);
  });

  it('task 5: no state of the restored type in the directory is NOT proof of absence (a page cap can cut the list): the row holds, nothing sent or listed', async () => {
    const r = await migRig();
    r.addIssue(1);
    const id = await r.applied([leaf(1, 'k1')]);
    const noUnstarted = { ...DIRECTORY, states: DIRECTORY.states.filter((s) => s.type !== 'unstarted') };
    (r.deps as { directory: unknown }).directory = { get: () => noUnstarted, filledAt: () => T - 1000, projectStatusesRead: () => 'read' };
    expect(r.mig.act(reportItem(r, id), id, 'put-back', null)).toEqual({ ok: true });
    await r.until(() => r.stateOf(id) === 'put-back', 6);
    expect(r.stateOf(id)).not.toBe('put-back');
    expect(putBackAsks(r).filter((a) => a.op === 'issueUpdate')).toHaveLength(0);
    expect(r.plan.migrationById(id)!.report!.putBackFailed ?? []).toEqual([]);
  });

  it("put back leaves the project's Upkeep epic in place, and inbound keeps placing into it", async () => {
    const r = await migRig();
    r.addIssue(1);
    const id = await r.applied([entry(1, 'upkeep')]);
    const epic = r.plan.upkeepEpicOf('project-a')!;
    expect(epic).not.toBeNull();
    await putBack(r, id);
    const after = r.plan.upkeepEpicOf('project-a')!;
    expect(after).toMatchObject({ id: epic.id, state: epic.state });
    expect(after.state).not.toBe('dropped');
    expect(after.putBackAt).toBeNull();
    expect(r.plan.movesOf(id).filter((m) => m.subject.startsWith('epic:'))).toEqual([]);
    expect(r.asks.filter((a) => a.op === 'projectUpdate')).toEqual([]);                 // its Linear project is not canceled
    expect(tx(r.coord.db, () => r.plan.ensureUpkeepEpicInTx('project-a', r.t.now))).toBe(epic.id);   // inbound reuses it
  });

  it('put back runs a few issues a tick and finishes', async () => {
    const r = await migRig();
    r.addProgramme('prog-b', 'done');
    for (let n = 1; n <= 5; n += 1) r.addIssue(n);
    const id = await r.applied([1, 2, 3, 4, 5].map((n) => B_LEAF(n, `k${n}`)), STRUCTURE);
    expect(r.mig.act(reportItem(r, id), id, 'put-back', null)).toEqual({ ok: true });
    r.asks.length = 0;
    const per: number[] = [];
    let projectBeforeIssuesDone = false;
    for (let i = 0; i < 12 && r.stateOf(id) !== 'put-back'; i += 1) {
      const from = r.asks.length;
      await r.tick();
      const slice = r.asks.slice(from);
      per.push(slice.filter((a) => a.pass === 'put-back' && a.op === 'issueUpdate').length);
      const restored = [...r.issues.values()].filter((x) => x.projectId === null).length;
      if (restored < 5 && slice.some((a) => a.op === 'projectUpdate')) projectBeforeIssuesDone = true;
    }
    expect(r.stateOf(id)).toBe('put-back');
    expect(Math.max(...per)).toBeLessThanOrEqual(PUT_BACK_ISSUES_PER_TICK);
    expect(per.reduce((a, b) => a + b, 0)).toBe(5);
    expect(per.length).toBeGreaterThanOrEqual(3);
    expect(projectBeforeIssuesDone).toBe(false);             // a project is canceled only after every issue left it
    expect(r.asks.filter((a) => a.op === 'projectUpdate')).toHaveLength(1);
  });

  it('a created milestone is written nothing and listed', async () => {
    const r = await migRig();
    r.addProgramme('prog-b', 'done');
    r.addIssue(1);
    const id = await r.applied([B_LEAF(1, 'k1')], STRUCTURE);
    const cp = r.plan.movesOf(id).find((m) => m.kind === 'checkpoint')!;
    r.asks.length = 0;
    await putBack(r, id);
    expect(putBackAsks(r).filter((a) => a.op.startsWith('projectMilestone'))).toEqual([]);
    expect(r.asks.filter((a) => a.input['id'] === cp.linearId)).toEqual([]);
    expect(r.plan.migrationById(id)!.report!.milestonesLeft).toEqual([cp.subject]);
    expect(r.plan.movesOf(id).find((m) => m.id === cp.id)!.revertedAt).not.toBeNull();   // handled: listed once, never again
  });

  it("put back restores an adopted issue's title and description", async () => {
    const r = await migRig();
    r.addIssue(1, { title: 'A person wrote this title', description: 'And this long description' });
    const id = await r.applied([leaf(1, 'k1')]);
    expect(r.issues.get(U(101))!.description).toContain('kept by ccrc');
    await putBack(r, id);
    const w = putBackAsks(r).find((a) => a.op === 'issueUpdate')!;
    expect(w.input).toMatchObject({ id: U(101), title: 'A person wrote this title', description: 'And this long description', projectId: null, projectMilestoneId: null, parentId: null, stateId: U(21), teamId: WS.a.teams[0].id });
    expect(r.issues.get(U(101))).toMatchObject({ title: 'A person wrote this title', description: 'And this long description' });
  });

  it('a coordinator\'s own drop whose why reads "put back" is still canceled by the sync', async () => {
    const r = await migRig();
    const t: NewTicket = { program: SLUG, epicKey: 'e1', checkpointKey: 'c1', key: 'own', kind: 'work', title: 'Our own ticket', body: 'Do it', project: 'project-a', source: 'plan' };
    applyPlanChanges(r.db, SLUG, changes({ tickets: { insert: [t], update: [], drop: [] } }), OWNER, r.t.now, null);
    await r.sync.passFor(SLUG, r.t.now + 60_000);
    const issueId = r.opsOf('issueCreate').length;
    expect(issueId).toBe(1);
    const tid = r.plan.planOf(SLUG).epics[0]!.tickets[0]!.id;
    const bound = r.plan.bindingOf('ticket', tid, WS.a.id)!;
    r.issues.set(bound.linearId!, { id: bound.linearId!, identifier: 'AAA-50', title: 'Our own ticket', description: 'x', teamKey: 'AAA', stateType: 'unstarted', projectId: null, milestoneId: null, parentId: null });
    applyPlanChanges(r.db, SLUG, changes({ tickets: { insert: [], update: [], drop: [{ id: tid, why: 'put back' }] } }), OWNER, r.t.now, null);
    expect(r.plan.ticketById(tid)!.putBackAt).toBeNull();     // a plain drop: not a migration's put back
    r.asks.length = 0;
    r.t.now += 60_000;
    await r.sync.passFor(SLUG, r.t.now + 60_000);
    expect(r.issues.get(bound.linearId!)!.stateType).toBe('canceled');
    expect(r.asks.filter((a) => a.op === 'issueUpdate' && a.input['id'] === bound.linearId)).toHaveLength(1);
  });

  it('a sync pass between two put-back writes writes nothing to a restored issue', async () => {
    const r = await migRig();
    r.addIssue(1); r.addIssue(2);
    const id = await r.applied([leaf(1, 'k1'), leaf(2, 'k2')]);
    expect(r.mig.act(reportItem(r, id), id, 'put-back', null)).toEqual({ ok: true });
    let n = 0;
    r.override.current = (ask) => {
      if (ask.pass === 'put-back' && ask.op === 'issueUpdate') { n += 1; if (n === 2) return fail('unreachable'); }
      return undefined;
    };
    await r.tick();
    expect(r.stateOf(id)).toBe('applied');                    // half done: the second restore was refused
    const restored = [...r.issues.values()].filter((i) => i.projectId === null && i.title.startsWith('Issue'));
    expect(restored).toHaveLength(1);
    // the sync's pass runs between the two writes
    r.asks.length = 0;
    r.plan.markSyncDue(SLUG, r.t.now);
    r.t.now += 60_000;
    await r.sync.passFor(SLUG, r.t.now + 60_000);
    expect(r.asks.filter((a) => a.op === 'issueUpdate' || a.op === 'issueCreate')).toEqual([]);
    expect(restored[0]!).toMatchObject({ projectId: null, description: expect.not.stringContaining('kept by ccrc') });
    await r.until(() => r.stateOf(id) === 'put-back', 20);
    expect(r.stateOf(id)).toBe('put-back');
    expect([...r.issues.values()].every((i) => i.projectId === null)).toBe(true);
    expect(T).toBeGreaterThan(0);
  });

  it('the team is no longer managed after put back', async () => {
    const r = await migRig();
    r.addIssue(1);
    const id = await r.applied([leaf(1, 'k1')]);
    expect(r.plan.managedTeams()).toEqual([{ workspaceId: WS.a.id, teamKey: 'AAA' }]);
    expect(r.mig.act(reportItem(r, id), id, 'put-back', null)).toEqual({ ok: true });
    expect(r.plan.managedTeams()).toEqual([{ workspaceId: WS.a.id, teamKey: 'AAA' }]);   // asked, not yet done
    await r.until(() => r.stateOf(id) === 'put-back', 30);
    expect(r.plan.managedTeams()).toEqual([]);
    // the report closes after a put back and the next team may start
    expect(r.mig.act(reportItem(r, id), id, 'done', null)).toEqual({ ok: true });
    expect(r.plan.migrationById(id)!.reportDoneAt).not.toBeNull();
  });
});

describe('put back and a live binding (review 3004, D-8186)', () => {
  it('put back never reads or writes an issue a live binding now holds: it is listed taken and put back still finishes', async () => {
    const r = await migRig();
    r.addIssue(1); r.addIssue(2);
    const id = await r.applied([entry(1, 'stale'), entry(2, 'stale')]);
    const t: NewTicket = { program: SLUG, epicKey: 'e1', checkpointKey: 'c1', key: 'held1', kind: 'work', title: 'held1', body: 'x', project: 'project-a', source: 'inbound' };
    applyPlanChanges(r.db, SLUG, changes({ tickets: { insert: [t], update: [], drop: [] } }), OWNER, r.t.now, null);
    const tk = r.plan.planOf(SLUG).epics[0]!.tickets.find((x) => x.key === 'held1')!.id;
    adoptIssueBindingInTx(r.db, tk, WS.a.id, 'AAA', U(101), 'AAA-1', r.t.now);
    const before = r.asks.length;
    await putBack(r, id);
    // review 3016 A1: put back's read is `issueOwned` on pass `migration`, so it is the id that is looked for, not the pass.
    expect(r.asks.slice(before).filter((a) => a.input['id'] === U(101))).toEqual([]);
    expect(r.issues.get(U(101))!.stateType).toBe('canceled');      // left as it is
    expect(r.issues.get(U(102))!.stateType).toBe('unstarted');     // the other one is restored
    const rep = r.plan.migrationById(id)!.report!;
    expect(rep.taken).toEqual(['AAA-1']);
    expect(rep.movedSince).toEqual([]);
  });
});

describe('a take that lands while put back reads or waits to write (review 3016 F1, A2; D-8186, D-8796)', () => {
  const hold = (r: MigRig, n: number, key: string): void => {
    const t: NewTicket = { program: SLUG, epicKey: 'e1', checkpointKey: 'c1', key, kind: 'work', title: key, body: 'x', project: 'project-a', source: 'inbound' };
    applyPlanChanges(r.db, SLUG, changes({ tickets: { insert: [t], update: [], drop: [] } }), OWNER, r.t.now, null);
    const tid = r.plan.planOf(SLUG).epics[0]!.tickets.find((x) => x.key === key)!.id;
    adoptIssueBindingInTx(r.db, tid, WS.a.id, 'AAA', U(100 + n), `AAA-${n}`, r.t.now);
  };
  const restores = (r: MigRig, n: number) => putBackAsks(r).filter((a) => a.op === 'issueUpdate' && a.input['id'] === U(100 + n));

  it('a take during put back\'s read of an issue sends nothing for it: listed taken, its row handled, put back goes on', async () => {
    const r = await migRig();
    r.addIssue(1); r.addIssue(2);
    const id = await r.applied([entry(1, 'stale'), entry(2, 'stale')]);
    const flights = vi.spyOn(r.sync, 'withFlight');
    let taken = false;
    r.override.current = (ask) => { if (ask.op === 'issueOwned' && ask.input['id'] === U(101) && !taken) { taken = true; hold(r, 1, 'held1'); } return undefined; };
    await putBack(r, id);
    expect(taken).toBe(true);
    expect(flights.mock.calls.some(([key]) => key === `migration:${U(101)}`)).toBe(false);
    expect(restores(r, 1)).toEqual([]);
    expect(r.issues.get(U(101))!.stateType).toBe('canceled');      // left as it is
    expect(r.issues.get(U(102))!.stateType).toBe('unstarted');     // the next row is restored
    expect(r.plan.migrationById(id)!.report!.taken).toEqual(['AAA-1']);
    expect(r.plan.movesOf(id).find((x) => x.identifier === 'AAA-1')!.revertedAt).not.toBeNull();
  });

  it('a take that lands as the write\'s flight starts sends nothing for it: listed taken, its row handled', async () => {
    const r = await migRig();
    r.addIssue(1); r.addIssue(2);
    const id = await r.applied([entry(1, 'stale'), entry(2, 'stale')]);
    const real = r.sync.withFlight.bind(r.sync);
    let taken = false;
    vi.spyOn(r.sync, 'withFlight').mockImplementation(((key: string, fn: () => Promise<unknown>) => {
      if (key === `migration:${U(101)}` && !taken) { taken = true; hold(r, 1, 'held1'); }
      return real(key, fn);
    }) as typeof r.sync.withFlight);
    await putBack(r, id);
    expect(taken).toBe(true);
    expect(restores(r, 1)).toEqual([]);
    expect(r.issues.get(U(101))!.stateType).toBe('canceled');
    expect(r.issues.get(U(102))!.stateType).toBe('unstarted');
    expect(r.plan.migrationById(id)!.report!.taken).toEqual(['AAA-1']);
    expect(r.plan.movesOf(id).find((x) => x.identifier === 'AAA-1')!.revertedAt).not.toBeNull();
  });

  it('A2: a take found by put back is marked handled and listed taken together, so a crash between them loses nothing', async () => {
    const r = await migRig();
    r.addIssue(1); r.addIssue(2);
    const id = await r.applied([entry(1, 'stale'), entry(2, 'stale')]);
    const first = r.plan.movesOf(id).filter((x) => x.kind === 'issue').sort((a, b) => b.id - a.id)[0]!;   // put back's first row
    const n = Number(first.identifier!.split('-')[1]);
    hold(r, n, 'heldx');
    // the report save after the row is marked handled fails, as a restart between the two would
    const crash = vi.spyOn(r.mig as unknown as { saveMovedSince: () => never }, 'saveMovedSince').mockImplementationOnce(() => { throw new Error('crash'); });
    expect(r.mig.act(reportItem(r, id), id, 'put-back', null)).toEqual({ ok: true });
    await expect(r.tick()).rejects.toThrow('crash');
    // the mark went with the failed save: the row is not left handled with the take forgotten (a handled row is never revisited)
    expect(r.plan.movesOf(id).find((x) => x.id === first.id)!.revertedAt).toBeNull();
    crash.mockRestore();
    await putBack(r, id);
    expect(r.plan.movesOf(id).find((x) => x.id === first.id)!.revertedAt).not.toBeNull();
    expect(r.plan.migrationById(id)!.report!.taken).toEqual([first.identifier]);
  });

  it('a take during put back\'s read of an issue the owner also reopened is listed taken, not moved since', async () => {
    const r = await migRig();
    r.addIssue(1); r.addIssue(2);
    const id = await r.applied([entry(1, 'stale'), entry(2, 'stale')]);
    let taken = false;
    r.override.current = (ask) => {
      if (ask.op === 'issueOwned' && ask.input['id'] === U(101) && !taken) { taken = true; hold(r, 1, 'held1'); r.issues.get(U(101))!.stateType = 'started'; }
      return undefined;
    };
    await putBack(r, id);
    expect(taken).toBe(true);
    expect(restores(r, 1)).toEqual([]);
    const rep = r.plan.migrationById(id)!.report!;
    expect(rep.taken).toEqual(['AAA-1']);
    expect(rep.movedSince).toEqual([]);
  });
});

// ── D-9222 (wave 9, Task 4, P5): one executor turn a tick; a Put back is a queued request ─────────────────────────────────────
describe('the executor takes one turn a tick (P5; D-9222)', () => {
  /** An applied row of its own, built from stored columns: `n` closed issues (numbers from `first`), their move rows applied. */
  function appliedRow(r: MigRig, team: string, first: number, n: number): number {
    const mid = r.plan.insertMigration({ workspaceId: WS.a.id, teamKey: team, project: 'project-a', now: r.t.now });
    for (let k = first; k < first + n; k += 1) {
      const issue = r.addIssue(k);
      const before = { state: issue.stateType, team: 'AAA', project: null, parent: null, milestone: null, title: issue.title, description: issue.description };
      issue.stateType = 'canceled';
      const row = r.plan.insertMove({ migrationId: mid, subject: `issue:${issue.id}`, kind: 'issue', linearId: issue.id, identifier: issue.identifier, before, after: { expect: { state: 'canceled' }, close: 'stale' } });
      r.plan.setMove(row.id, { appliedAt: r.t.now });
    }
    r.plan.setMigration(mid, ['proposing'], { state: 'applied', appliedAt: r.t.now, report: { skipped: [], waiting: [], movedSince: [], milestonesLeft: [] } }, r.t.now);
    return mid;
  }
  const askPutBack = (r: MigRig, id: number, at: number): void => { r.plan.setMigration(id, ['applied'], { putBackAskedAt: at }, r.t.now); };
  const issuesRestored = (r: MigRig): string[] => r.asks.filter((a) => a.pass === 'put-back' && a.op === 'issueUpdate').map((a) => String(a.target));

  it('a Put back asked during an apply runs after the apply, never beside it', async () => {
    const r = await migRig();
    const first = appliedRow(r, 'BBB', 20, 1);
    r.plan.setMigration(first, ['applied'], { reportDoneAt: r.t.now }, r.t.now);
    r.addIssue(5);
    let sends = 0;
    r.override.current = (ask) => (ask.op === 'issueUpdate' && ask.input['id'] === U(105) && 'stateId' in ask.input && (sends += 1) <= 2 ? fail('timeout', true) : undefined);
    const mid = r.plan.insertMigration({ workspaceId: WS.a.id, teamKey: 'AAA', project: 'project-a', now: r.t.now });
    const snap = { state: 'unstarted', team: 'AAA', project: null, parent: null, milestone: null, title: 'Issue 5', description: 'Body 5' };
    r.plan.setMigration(mid, ['proposing'], { state: 'approved', map: { team: 'AAA', entries: [entry(5, 'stale')], snapshot: { [U(105)]: snap } } }, r.t.now);
    await r.tick();                                                    // the apply starts and its first state send is unknown
    expect(r.stateOf(mid)).toBe('applying');
    askPutBack(r, first, r.t.now);                                     // Put back is asked during it
    const seen: string[] = [];
    r.watch.current = (ask) => { if (ask.pass === 'put-back') seen.push(r.stateOf(mid)); };
    await r.until(() => r.stateOf(first) === 'put-back', 10);
    expect(r.stateOf(mid)).toBe('applied');
    expect(r.stateOf(first)).toBe('put-back');
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((s) => s === 'applied')).toBe(true);
  });

  it('two Put backs drain in request order across a restart', async () => {
    const r = await migRig();
    const lower = appliedRow(r, 'AAA', 30, 3);                         // the lower row id, asked SECOND
    const higher = appliedRow(r, 'BBB', 40, 3);                        // the higher row id, asked FIRST
    askPutBack(r, higher, r.t.now + 1);
    askPutBack(r, lower, r.t.now + 2);
    await r.tick();
    expect(r.stateOf(higher)).toBe('applied');                         // three issues, two a tick: not done yet
    r.restart();
    await r.until(() => r.stateOf(higher) === 'put-back' && r.stateOf(lower) === 'put-back', 10);
    expect([r.stateOf(higher), r.stateOf(lower)]).toEqual(['put-back', 'put-back']);
    const order = issuesRestored(r);
    expect(order).toHaveLength(6);
    expect(order.slice(0, 3).every((i) => /^AAA-4/.test(i))).toBe(true);
    expect(order.slice(3).every((i) => /^AAA-3/.test(i))).toBe(true);
  });
});
