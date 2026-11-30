// The automatic-ticket setting's decider and the decider of which pull request gets a ticket (D-9205, D-9206, D-9208).
import { describe, it, expect } from 'vitest';
import {
  FLEET_READ_FRESH_MS, FLEET_REREAD_MS, autoTicketFor, autoTicketResolved, fleetProjectAtFiling, fleetReadFresh, fleetTicketSteps, fleetWorkspaceOf, rereadOutcome, reviewNoteBody, reviewedTipOf,
  type FleetHome, type FleetLanding, type FleetProject, type FleetProjectMeasure, type FleetProjectNow, type FleetRow, type FleetSight, type FleetTicketFacts, type FleetTicketStep,
} from '../src/coord/fleetTicketPolicy.js';
import type { AutoTicketChoice, AutoTicketOverride, HierarchyState } from '../../shared/plan.js';
import type { TeamRoutes } from '../src/linear/route.js';

describe('a review note (D-9208)', () => {
  const sha = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
  const line = (tip: string): string => `{"reviewedTip":"${tip}","report":"/abs/path"}\nThe review reads fine.`;
  it('reviewedTipOf reads a well-formed first line', () => {
    expect(reviewedTipOf(line(sha))).toBe(sha);
  });
  it('reviewedTipOf answers null for anything else', () => {
    expect(reviewedTipOf(line(sha.slice(1)))).toBeNull();
    expect(reviewedTipOf(line(sha.toUpperCase()))).toBeNull();
    expect(reviewedTipOf('not json\n' + line(sha))).toBeNull();
    expect(reviewedTipOf('')).toBeNull();
    expect(reviewedTipOf(null)).toBeNull();
  });
  it('reviewNoteBody names the round and the first 12 characters of the tip', () => {
    expect(reviewNoteBody(2, sha)).toBe('Review round 2 read a1b2c3d4e5f6 and closed done.');
    expect(reviewNoteBody(1, null)).toBe('Review round 1 closed done.');
  });
});

describe('autoTicketFor (D-9205)', () => {
  const table: [string | null, AutoTicketOverride, AutoTicketChoice, boolean][] = [
    [null, 'on', 'on', false],
    [null, 'default', 'on', false],
    ['AAA', 'default', 'on', true],
    ['AAA', 'default', 'off', false],
    ['AAA', 'off', 'on', false],
    ['AAA', 'on', 'off', true],
  ];
  for (const [key, override, global, want] of table) {
    it(`team ${String(key)}, override ${override}, global ${global} -> ${String(want)}`, () => {
      expect(autoTicketFor({ teamKey: key, autoTickets: override }, global)).toBe(want);
    });
  }

  it('autoTicketResolved shows what Default follows', () => {
    expect(autoTicketResolved('default', 'off')).toBe('off');
    expect(autoTicketResolved('default', 'on')).toBe('on');
    expect(autoTicketResolved('on', 'off')).toBe('on');
    expect(autoTicketResolved('off', 'on')).toBe('off');
  });
});

// ── fleetTicketSteps (D-9206, D-9208) ───────────────────────────────────────────────────────────────────────────────────
const SINCE = 1_000;
const NOW = 10_000_000_000;
const sight = (o: Partial<FleetSight> = {}): FleetSight => ({
  project: 'project-a', pr: 7, source: 'session', author: 'lane-a-1', sessionId: 'lane-a-1', title: 'Fix the thing', branch: 'ws/fix-the-thing',
  read: 'measured', phase: 'open', firstSeenAt: SINCE + 1, ...o,
});
const project = (o: Partial<FleetProject> = {}): FleetProject => ({
  project: 'project-a', teamKey: 'AAA', mode: 'public', slug: 'owner/repo', on: true, managed: 'yes', workspaceId: 'ws-a', ...o,
});
const home = (o: Partial<FleetHome> = {}): FleetHome => ({ program: 'prog-a', ended: false, newestRunEpic: null, liveEpics: [], ...o });
const row = (o: Partial<FleetRow> = {}): FleetRow => ({
  id: 1, project: 'project-a', pr: 7, ticketState: 'started', lastPhase: 'open', rereadAt: null, settledAt: null, ...o,
});
const facts = (o: Partial<FleetTicketFacts> = {}): FleetTicketFacts => ({
  now: NOW, since: SINCE, sights: [], landing: [], landingUnread: [], projects: [project()], homes: {}, rows: [], privateTrackerKeys: [], ...o,
});
const landing = (o: Partial<FleetLanding> = {}): FleetLanding => ({ project: 'project-a', pr: 7, runId: null, state: 'queued', ...o });
const filed = (steps: FleetTicketStep[]) => steps.filter((s): s is Extract<FleetTicketStep, { kind: 'file' }> => s.kind === 'file');

describe('rereadOutcome (D-9206)', () => {
  const cases: [string, Parameters<typeof rereadOutcome>[0], ReturnType<typeof rereadOutcome>][] = [
    ['a row answer records its phase', { kind: 'row', phase: 'merged' }, { kind: 'observe', phase: 'merged', rereadAt: 50 }],
    ['an open row answer records open', { kind: 'row', phase: 'open' }, { kind: 'observe', phase: 'open', rereadAt: 50 }],
    ['an absent answer reads closed, as the landing line reads absence, and stamps the read', { kind: 'absent' }, { kind: 'observe', phase: 'closed', rereadAt: 50 }],
    ['an unmeasured answer changes nothing', { kind: 'unmeasured' }, { kind: 'none' }],
  ];
  it.each(cases)('%s', (_n, read, want) => {
    expect(rereadOutcome(read, 50)).toEqual(want);
  });
});

/** The Linear store's routes: each team key in the named workspace. */
const routesOf = (teams: Record<string, string>): TeamRoutes => ({
  slots: [...new Set(Object.values(teams))].map((ws) => ({
    ref: { source: 'file' as const, id: ws }, workspaceId: ws, urlKey: ws, teamKeys: Object.keys(teams).filter((k) => teams[k] === ws),
  })),
  unreadableWorkspaces: new Set<string>(), unreadableLegacy: false,
});
/** Two readings' slots side by side: one team key may sit in both. */
const routesOf2 = (a: Record<string, string>, b: Record<string, string>): TeamRoutes => ({ ...routesOf(a), slots: [...routesOf(a).slots, ...routesOf(b).slots] });

describe('fleetProjectAtFiling (D-9206)', () => {
  const measure: FleetProjectMeasure = { project: 'project-a', teamKey: 'AAA', workspacePin: null };
  const now = (row: Partial<NonNullable<FleetProjectNow['row']>> | null = {}, state: HierarchyState = 'migrated'): FleetProjectNow => ({
    row: row === null ? null : { teamKey: 'AAA', workspaceId: null, autoTickets: 'default', ...row }, mode: 'public', slug: 'owner/repo', state,
  });
  const cases: [string, FleetProjectNow, AutoTicketChoice | 'unreadable', Pick<FleetProject, 'teamKey' | 'on' | 'managed' | 'workspaceId'>][] = [
    ['the measured link with the setting On: the measurement stands', now(), 'on', { teamKey: 'AAA', on: true, managed: 'yes', workspaceId: 'ws-a' }],
    ['the global setting read Off now', now(), 'off', { teamKey: 'AAA', on: false, managed: 'yes', workspaceId: 'ws-a' }],
    ['the setting unreadable now: nothing files', now(), 'unreadable', { teamKey: 'AAA', on: false, managed: 'yes', workspaceId: 'ws-a' }],
    ['the project\'s override read Off now', now({ autoTickets: 'off' }), 'on', { teamKey: 'AAA', on: false, managed: 'yes', workspaceId: 'ws-a' }],
    ['the project\'s override read On under a global Off', now({ autoTickets: 'on' }), 'off', { teamKey: 'AAA', on: true, managed: 'yes', workspaceId: 'ws-a' }],
    ['the team key cleared: off, and the measurement does not stand', now({ teamKey: null }), 'on', { teamKey: null, on: false, managed: 'unmeasured', workspaceId: null }],
    ['the project\'s row gone', now(null), 'on', { teamKey: null, on: false, managed: 'unmeasured', workspaceId: null }],
    ['another team key: the new link waits a pass', now({ teamKey: 'DDD' }), 'on', { teamKey: 'DDD', on: true, managed: 'unmeasured', workspaceId: null }],
    ['a pin set since the measurement', now({ workspaceId: 'ws-a' }), 'on', { teamKey: 'AAA', on: true, managed: 'unmeasured', workspaceId: null }],
  ];
  const same = { measuredOn: routesOf({ AAA: 'ws-a', DDD: 'ws-a' }), now: routesOf({ AAA: 'ws-a', DDD: 'ws-a' }) };
  it.each(cases)('%s', (_n, read, global, want) => {
    expect(fleetProjectAtFiling(measure, read, global, same)).toEqual({ project: 'project-a', mode: 'public', slug: 'owner/repo', ...want });
  });
  // `managed` is the span's own measure of the team (review 4489 F2), whatever any earlier reading said.
  const states: [HierarchyState, FleetProject['managed']][] = [
    ['migrated', 'yes'], ['put-back', 'no'], ['migrating', 'no'], ['map-waiting', 'no'], ['not-migrated', 'no'], ['unmeasured', 'unmeasured'],
  ];
  it.each(states)('the span\'s team state %s on the standing link reads managed %s', (state, want) => {
    expect(fleetProjectAtFiling(measure, now({}, state), 'on', same).managed).toBe(want);
  });
  it('a pin that stands with the measurement keeps it', () => {
    expect(fleetProjectAtFiling({ ...measure, workspacePin: 'ws-a' }, now({ workspaceId: 'ws-a' }), 'on', same)).toMatchObject({ managed: 'yes', workspaceId: 'ws-a' });
  });

  // The routes read after the last awaited read against the reading the team state was measured over (review 4478 F2).
  const moved: [string, TeamRoutes | null, TeamRoutes | null][] = [
    ['the team routed to another workspace now', routesOf({ AAA: 'ws-a' }), routesOf({ AAA: 'ws-b' })],
    ['the routes unreadable now', routesOf({ AAA: 'ws-a' }), null],
    ['the team in two workspaces now (ambiguous for an unpinned row)', routesOf({ AAA: 'ws-a' }), routesOf2({ AAA: 'ws-a' }, { AAA: 'ws-b' })],
    ['the team unknown now', routesOf({ AAA: 'ws-a' }), routesOf({ BBB: 'ws-a' })],
    ['the routes unreadable when the team was measured', null, routesOf({ AAA: 'ws-a' })],
  ];
  it.each(moved)('%s: the measurement does not stand, so every home waits', (_n, measuredOn, routesNow) => {
    expect(fleetProjectAtFiling(measure, now(), 'on', { measuredOn, now: routesNow })).toMatchObject({ on: true, managed: 'unmeasured', workspaceId: null });
  });
  it('the same workspace over both readings: the measurement stands', () => {
    expect(fleetProjectAtFiling(measure, now(), 'on', { measuredOn: routesOf({ AAA: 'ws-a' }), now: routesOf({ AAA: 'ws-a', BBB: 'ws-b' }) }))
      .toMatchObject({ managed: 'yes', workspaceId: 'ws-a' });
  });
});

describe('fleetWorkspaceOf (D-9206)', () => {
  it('answers the resolved workspace, and null for no team key, no routes or no unique route', () => {
    expect(fleetWorkspaceOf(routesOf({ AAA: 'ws-a' }), { teamKey: 'AAA', workspaceId: null })).toBe('ws-a');
    expect(fleetWorkspaceOf(routesOf2({ AAA: 'ws-a' }, { AAA: 'ws-b' }), { teamKey: 'AAA', workspaceId: 'ws-b' })).toBe('ws-b');
    expect(fleetWorkspaceOf(routesOf({ AAA: 'ws-a' }), { teamKey: null, workspaceId: null })).toBeNull();
    expect(fleetWorkspaceOf(null, { teamKey: 'AAA', workspaceId: null })).toBeNull();
    expect(fleetWorkspaceOf(routesOf2({ AAA: 'ws-a' }, { AAA: 'ws-b' }), { teamKey: 'AAA', workspaceId: null })).toBeNull();
  });
});

describe('fleetReadFresh (D-9206)', () => {
  const cases: [string, number, boolean][] = [
    ['a read taken now is fresh', NOW, true],
    ['a read one ms inside the window is fresh', NOW - FLEET_READ_FRESH_MS + 1, true],
    ['a read exactly the window old is stale', NOW - FLEET_READ_FRESH_MS, false],
    ['an older read is stale', NOW - FLEET_REREAD_MS, false],
  ];
  it.each(cases)('%s', (_n, readAt, want) => {
    expect(fleetReadFresh(readAt, NOW)).toBe(want);
  });
});

describe('fleetTicketSteps: filing', () => {
  it('files an open pull request seen after `since` in Upkeep when its author has no programme', () => {
    const steps = fleetTicketSteps(facts({ sights: [sight()] }));
    expect(steps).toEqual([{
      kind: 'file', project: 'project-a', pr: 7, author: 'lane-a-1', sessionId: 'lane-a-1', home: { kind: 'upkeep' },
      title: 'Fix the thing', body: 'Pull request: https://github.com/owner/repo/pull/7',
    }]);
  });

  it('a sight before `since` files nothing (D-9208), and one exactly at `since` files', () => {
    expect(fleetTicketSteps(facts({ sights: [sight({ firstSeenAt: SINCE - 1 })] }))).toEqual([]);
    expect(filed(fleetTicketSteps(facts({ sights: [sight({ firstSeenAt: SINCE })] })))).toHaveLength(1);
  });

  it('merged, closed and unmeasured sights file nothing', () => {
    for (const phase of ['merged', 'closed', 'unmeasured'] as const) {
      expect(fleetTicketSteps(facts({ sights: [sight({ phase })] })), phase).toEqual([]);
    }
  });

  it('a project that is Off, or has no team key, or is absent files nothing', () => {
    expect(fleetTicketSteps(facts({ sights: [sight()], projects: [project({ on: false })] }))).toEqual([]);
    expect(fleetTicketSteps(facts({ sights: [sight()], projects: [] }))).toEqual([]);
  });

  it('a pull request that already has a row files nothing', () => {
    expect(filed(fleetTicketSteps(facts({ sights: [sight()], rows: [row()] })))).toEqual([]);
  });

  it('a landing entry with a run id for the same pull request blocks filing; one without does not; another pull request does not', () => {
    expect(fleetTicketSteps(facts({ sights: [sight()], landing: [landing({ runId: 4 })] }))).toEqual([]);
    expect(filed(fleetTicketSteps(facts({ sights: [sight()], landing: [landing({ runId: null })] })))).toHaveLength(1);
    expect(filed(fleetTicketSteps(facts({ sights: [sight()], landing: [landing({ runId: 4, pr: 8 })] })))).toHaveLength(1);
  });

  it('a project whose line is unread files nothing while a run could own the pull request', () => {
    expect(fleetTicketSteps(facts({ sights: [sight()], landingUnread: ['project-a'] }))).toEqual([]);
  });

  it('a private project whose branch names a team issue files nothing; a public one still files', () => {
    const branch = 'ws/key-123-foo';
    expect(fleetTicketSteps(facts({
      sights: [sight({ branch })], projects: [project({ teamKey: 'KEY', mode: 'private' })],
    }))).toEqual([]);
    expect(filed(fleetTicketSteps(facts({
      sights: [sight({ branch })], projects: [project({ teamKey: 'KEY', mode: 'public' })],
    })))).toHaveLength(1);
    expect(filed(fleetTicketSteps(facts({
      sights: [sight({ branch: 'ws/other' })], projects: [project({ teamKey: 'KEY', mode: 'private' })],
    })))).toHaveLength(1);
  });

  it('two sights of one pull request file once, with the landing setter as author', () => {
    const steps = filed(fleetTicketSteps(facts({
      sights: [
        sight({ source: 'session', author: 'lane-a-1', sessionId: 'lane-a-1' }),
        sight({ source: 'landing', author: 'setter-a', sessionId: null, title: null, branch: null }),
      ],
    })));
    expect(steps).toHaveLength(1);
    expect(steps[0]!.author).toBe('setter-a');
    expect(steps[0]!.title).toBe('Fix the thing');
  });

  it('two sights, one before `since`: the one at or after it files', () => {
    expect(filed(fleetTicketSteps(facts({ sights: [sight({ firstSeenAt: 1 }), sight({ source: 'landing', author: 'setter-a' })] })))).toHaveLength(1);
  });

  it('an unmeasured sight files nothing, with or without a title; a measured one with no title files the fallback (D-9206)', () => {
    expect(fleetTicketSteps(facts({ sights: [sight({ read: 'unmeasured', title: null, branch: null })] }))).toEqual([]);
    expect(fleetTicketSteps(facts({ sights: [sight({ read: 'unmeasured' })] }))).toEqual([]);
    expect(filed(fleetTicketSteps(facts({ sights: [sight({ read: 'measured', title: null, branch: null })] })))[0]!.title).toBe('Pull request #7');
  });

  it('an unmeasured sight in a private project cannot bypass the branch skip: the measured one carries the branch (D-9206)', () => {
    const p = [project({ teamKey: 'KEY', mode: 'private' })];
    expect(fleetTicketSteps(facts({ projects: p, sights: [sight({ source: 'landing', author: 'setter-a', read: 'unmeasured', branch: null })] }))).toEqual([]);
    expect(fleetTicketSteps(facts({
      projects: p, sights: [sight({ source: 'landing', author: 'setter-a', read: 'unmeasured', branch: null }), sight({ branch: 'ws/key-123-foo' })],
    }))).toEqual([]);
  });

  it('a private project\'s landing sight with no branch waits; a public one files with no branch (D-9206)', () => {
    const landingSight = sight({ source: 'landing', author: 'setter-a', sessionId: null, title: null, branch: null });
    expect(fleetTicketSteps(facts({ sights: [landingSight], projects: [project({ mode: 'private' })] }))).toEqual([]);
    expect(filed(fleetTicketSteps(facts({ sights: [landingSight], projects: [project({ mode: 'public' })] })))).toMatchObject([{ author: 'setter-a', title: 'Pull request #7' }]);
    expect(filed(fleetTicketSteps(facts({ sights: [{ ...landingSight, branch: 'ws/other' }], projects: [project({ mode: 'private' })] })))).toHaveLength(1);
    // a session sight of the same pull request in the private project carries the branch, so it files under the session
    expect(filed(fleetTicketSteps(facts({ sights: [landingSight, sight()], projects: [project({ mode: 'private' })] })))
      .map((s) => s.author)).toEqual(['lane-a-1']);
  });

  it('an unmeasured landing sight does not make the author: the measured session sight files under its own author', () => {
    const steps = filed(fleetTicketSteps(facts({
      sights: [sight({ source: 'landing', author: 'setter-a', sessionId: null, read: 'unmeasured', title: null, branch: null }), sight()],
    })));
    expect(steps.map((s) => [s.author, s.title])).toEqual([['lane-a-1', 'Fix the thing']]);
  });

  it('an author whose home is unreadable waits; null (no programme) files in Upkeep (D-9206)', () => {
    expect(fleetTicketSteps(facts({ sights: [sight()], homes: { 'lane-a-1': { unreadable: true } } }))).toEqual([]);
    expect(filed(fleetTicketSteps(facts({ sights: [sight()], homes: { 'lane-a-1': null } })))[0]!.home).toEqual({ kind: 'upkeep' });
  });

  it('steps for several pull requests are sorted by project then pull request', () => {
    const steps = filed(fleetTicketSteps(facts({
      projects: [project(), project({ project: 'project-b' })],
      sights: [sight({ project: 'project-b', pr: 1 }), sight({ pr: 9 }), sight({ pr: 2 })],
    })));
    expect(steps.map((s) => `${s.project}#${s.pr}`)).toEqual(['project-a#2', 'project-a#9', 'project-b#1']);
  });
});

describe('fleetTicketSteps: the home', () => {
  const live = (id: number, state: 'planned' | 'active' | 'done' | 'dropped' = 'active', workspaceId: string | null = 'ws-a', project = 'project-a') =>
    ({ id, state, project, workspaceId });
  /** The epic home a step carries: the epic, and its project as decided (D-9206). */
  const at = (epicId: number, epicProject = 'project-a', program = 'prog-a') => ({ kind: 'epic' as const, program, epicId, epicProject });
  const homeOf = (h: FleetHome | null, managed: FleetProject['managed'] = 'yes') =>
    filed(fleetTicketSteps(facts({ sights: [sight()], homes: { 'lane-a-1': h }, projects: [project({ managed })] })))[0]?.home;

  it('the newest run\'s epic wins when it is planned or active', () => {
    expect(homeOf(home({ newestRunEpic: live(3, 'planned'), liveEpics: [live(9)] }))).toEqual(at(3));
    expect(homeOf(home({ newestRunEpic: live(3, 'active'), liveEpics: [live(9)] }))).toEqual(at(3));
  });

  it('a done or dropped newest-run epic falls to the active epic with the highest id, never a further planned one (D-9206)', () => {
    expect(homeOf(home({ newestRunEpic: live(3, 'done'), liveEpics: [live(4), live(8, 'planned'), live(6)] }))).toEqual(at(6));
    expect(homeOf(home({ newestRunEpic: null, liveEpics: [live(4), live(6)] }))).toEqual(at(6));
  });

  it('with no active epic, the planned epic with the lowest id (the next one) is the home (D-9206)', () => {
    expect(homeOf(home({ newestRunEpic: null, liveEpics: [live(9, 'planned'), live(3, 'planned'), live(5, 'planned'), live(2, 'done')] }))).toEqual(at(3));
  });

  it('a done or dropped epic is never chosen as home', () => {
    expect(homeOf(home({ newestRunEpic: live(3, 'dropped'), liveEpics: [live(5, 'done'), live(4, 'dropped')] }))).toEqual({ kind: 'upkeep' });
    expect(homeOf(home({ liveEpics: [live(5, 'done'), live(2, 'active')] }))).toEqual(at(2));
  });

  it('the step carries the chosen epic\'s own project, which the store re-checks (D-9206)', () => {
    expect(homeOf(home({ liveEpics: [live(2, 'active', 'ws-a', 'project-c')] }))).toEqual(at(2, 'project-c'));
  });

  it('no home, an ended programme or no live epic is Upkeep', () => {
    expect(homeOf(null)).toEqual({ kind: 'upkeep' });
    expect(homeOf(home({ ended: true, newestRunEpic: live(3), liveEpics: [live(3)] }))).toEqual({ kind: 'upkeep' });
    expect(homeOf(home())).toEqual({ kind: 'upkeep' });
  });

  it('Upkeep files only when the team is managed: unmeasured waits, no files nothing', () => {
    expect(homeOf(null, 'yes')).toEqual({ kind: 'upkeep' });
    expect(fleetTicketSteps(facts({ sights: [sight()], projects: [project({ managed: 'unmeasured' })] }))).toEqual([]);
    expect(fleetTicketSteps(facts({ sights: [sight()], projects: [project({ managed: 'no' })] }))).toEqual([]);
  });

  it('an epic home does not need the team to be managed', () => {
    expect(homeOf(home({ liveEpics: [live(2)] }), 'no')).toEqual(at(2));
  });

  // D-9206 (review 4457 F2): a pull request files only into an epic in its own project's Linear workspace.
  describe('the workspace', () => {
    const steps = (h: FleetHome | null, workspaceId: string | null = 'ws-a') =>
      fleetTicketSteps(facts({ sights: [sight()], homes: { 'lane-a-1': h }, projects: [project({ workspaceId })] }));
    const cases: [string, FleetHome | null, string | null, ReturnType<typeof homeOf> | 'waits'][] = [
      ['an epic in the same workspace files there', home({ liveEpics: [live(2)] }), 'ws-a', at(2)],
      ['the only live epic in another workspace waits, never Upkeep', home({ liveEpics: [live(2, 'active', 'ws-b')] }), 'ws-a', 'waits'],
      // A behaviour case: what a sight in an unmeasured workspace does, whichever line of homeOf answers it.
      ['behaviour: a pull request whose project\'s workspace is unmeasured files into no epic and waits', home({ liveEpics: [live(2)] }), null, 'waits'],
      ['an epic with no measured workspace waits', home({ liveEpics: [live(2, 'active', null)] }), 'ws-a', 'waits'],
      ['a newest-run epic in another workspace falls to the live epic in this one',
        home({ newestRunEpic: live(9, 'active', 'ws-b'), liveEpics: [live(9, 'active', 'ws-b'), live(3, 'planned')] }), 'ws-a', at(3)],
      ['an epic of another workspace that outranks is passed over for the next one here',
        home({ liveEpics: [live(8, 'active', 'ws-b'), live(4)] }), 'ws-a', at(4)],
      ['an unmeasured epic that outranks the match waits rather than guess',
        home({ liveEpics: [live(8, 'active', null), live(4)] }), 'ws-a', 'waits'],
      ['no programme files in Upkeep, whatever the workspace', null, null, { kind: 'upkeep' }],
      ['a programme with no live epic files in Upkeep, whatever the workspace', home({ liveEpics: [live(2, 'done', 'ws-b')] }), null, { kind: 'upkeep' }],
    ];
    it.each(cases)('%s', (_n, h, ws, want) => {
      const got = steps(h, ws);
      if (want === 'waits') expect(got).toEqual([]);
      else expect(filed(got)[0]?.home).toEqual(want);
    });
  });
});

describe('fleetTicketSteps: the text', () => {
  const one = (o: Partial<FleetTicketFacts> & { s?: Partial<FleetSight>; p?: Partial<FleetProject> } = {}) =>
    filed(fleetTicketSteps(facts({ sights: [sight(o.s)], projects: [project(o.p)], ...o })))[0]!;

  it('a title that names a tracker id falls back to `Pull request #<n>`', () => {
    expect(one({ s: { title: 'Fix AAA-12 now' } }).title).toBe('Pull request #7');
  });

  it('a missing or blank title falls back', () => {
    expect(one({ s: { title: null } }).title).toBe('Pull request #7');
    expect(one({ s: { title: '   ' } }).title).toBe('Pull request #7');
  });

  it('a private project keeps a title that names a tracker id', () => {
    expect(one({ s: { title: 'Fix AAA-12 now', branch: null }, p: { mode: 'private' } }).title).toBe('Fix AAA-12 now');
  });

  it('a private tracker key in the title is refused in a public project', () => {
    expect(one({ s: { title: 'Fix BBB-3 now' }, privateTrackerKeys: ['BBB'] }).title).toBe('Pull request #7');
  });

  it('the body has the link, or the bare number with no measured slug', () => {
    expect(one().body).toBe('Pull request: https://github.com/owner/repo/pull/7');
    expect(one({ p: { slug: null } }).body).toBe('Pull request #7');
  });

  it('a link that fails the public check falls back to the bare number; the programme line still rules on its own (D-9206)', () => {
    expect(one({ p: { slug: 'owner/AAA-5' } }).body).toBe('Pull request #7');
    const step = filed(fleetTicketSteps(facts({
      sights: [sight()], projects: [project({ slug: 'owner/AAA-5' })], homes: { 'lane-a-1': home({ liveEpics: [{ id: 2, state: 'active', project: 'project-a', workspaceId: 'ws-a' }] }) },
    })))[0]!;
    expect(step.body).toBe('Pull request #7\nProgramme: prog-a');
  });

  it('an epic home adds a Programme line; Upkeep does not', () => {
    const withHome = filed(fleetTicketSteps(facts({
      sights: [sight()], homes: { 'lane-a-1': home({ liveEpics: [{ id: 2, state: 'active', project: 'project-a', workspaceId: 'ws-a' }] }) },
    })))[0]!;
    expect(withHome.body).toBe('Pull request: https://github.com/owner/repo/pull/7\nProgramme: prog-a');
    expect(one().body).not.toContain('Programme:');
  });

  it('a programme line that fails the public check is left out, the rest stays', () => {
    const step = filed(fleetTicketSteps(facts({
      sights: [sight()], homes: { 'lane-a-1': home({ program: 'prog-aaa-5', liveEpics: [{ id: 2, state: 'active', project: 'project-a', workspaceId: 'ws-a' }] }) },
    })))[0]!;
    expect(step.home).toEqual({ kind: 'epic', program: 'prog-aaa-5', epicId: 2, epicProject: 'project-a' });
    expect(step.body).toBe('Pull request: https://github.com/owner/repo/pull/7');
    const bad = filed(fleetTicketSteps(facts({
      sights: [sight()], homes: { 'lane-a-1': home({ program: 'AAA-5', liveEpics: [{ id: 2, state: 'active', project: 'project-a', workspaceId: 'ws-a' }] }) },
    })))[0]!;
    expect(bad.body).toBe('Pull request: https://github.com/owner/repo/pull/7');
  });
});

describe('fleetTicketSteps: settling', () => {
  const steps = (o: Partial<FleetTicketFacts>) => fleetTicketSteps(facts(o));

  it('a landed entry settles done, a closed one dropped', () => {
    expect(steps({ rows: [row()], landing: [landing({ state: 'landed' })] })).toEqual([{ kind: 'settle', rowId: 1, to: 'done' }]);
    expect(steps({ rows: [row()], landing: [landing({ state: 'closed' })] })).toEqual([{ kind: 'settle', rowId: 1, to: 'dropped' }]);
  });

  it('the landing entry wins over a sight', () => {
    expect(steps({ rows: [row()], landing: [landing({ state: 'landed' })], sights: [sight({ phase: 'closed' })] }))
      .toEqual([{ kind: 'settle', rowId: 1, to: 'done' }]);
  });

  it('a sight settles: merged done, closed dropped', () => {
    expect(steps({ rows: [row()], sights: [sight({ phase: 'merged' })] })).toEqual([{ kind: 'settle', rowId: 1, to: 'done' }]);
    expect(steps({ rows: [row()], sights: [sight({ phase: 'closed' })] })).toEqual([{ kind: 'settle', rowId: 1, to: 'dropped' }]);
  });

  it('an open sight that differs from lastPhase observes; one that matches does nothing', () => {
    expect(steps({ rows: [row({ lastPhase: 'merged' })], sights: [sight({ phase: 'open' })] })).toEqual([{ kind: 'observe', rowId: 1, phase: 'open' }]);
    expect(steps({ rows: [row()], sights: [sight({ phase: 'open' })] })).toEqual([]);
  });

  it('an unseen row settles from lastPhase', () => {
    expect(steps({ rows: [row({ lastPhase: 'merged' })] })).toEqual([{ kind: 'settle', rowId: 1, to: 'done' }]);
    expect(steps({ rows: [row({ lastPhase: 'closed' })] })).toEqual([{ kind: 'settle', rowId: 1, to: 'dropped' }]);
  });

  it('an unseen open row re-reads when never read or read more than the interval ago, not before', () => {
    expect(steps({ rows: [row({ rereadAt: null })] })).toEqual([{ kind: 'reread', rowId: 1, project: 'project-a', pr: 7 }]);
    expect(steps({ rows: [row({ rereadAt: NOW - FLEET_REREAD_MS - 1 })] })).toHaveLength(1);
    expect(steps({ rows: [row({ rereadAt: NOW - FLEET_REREAD_MS + 1 })] })).toEqual([]);
  });

  it('a withdrawn entry is no settle source: the row falls to the sight and lastPhase rules', () => {
    const withdrawn = [landing({ state: 'withdrawn' })];
    expect(steps({ rows: [row({ lastPhase: 'merged' })], landing: withdrawn })).toEqual([{ kind: 'settle', rowId: 1, to: 'done' }]);
    expect(steps({ rows: [row({ lastPhase: 'closed' })], landing: withdrawn })).toEqual([{ kind: 'settle', rowId: 1, to: 'dropped' }]);
    expect(steps({ rows: [row()], landing: withdrawn, sights: [sight({ phase: 'merged' })] })).toEqual([{ kind: 'settle', rowId: 1, to: 'done' }]);
    expect(steps({ rows: [row({ rereadAt: null })], landing: withdrawn })).toEqual([{ kind: 'reread', rowId: 1, project: 'project-a', pr: 7 }]);
    expect(steps({ rows: [row({ rereadAt: NOW })], landing: withdrawn })).toEqual([]);
  });

  it('a project in landingUnread settles nothing from the line', () => {
    expect(steps({ rows: [row()], landing: [landing({ state: 'landed' })], landingUnread: ['project-a'] }))
      .toEqual([{ kind: 'reread', rowId: 1, project: 'project-a', pr: 7 }]);
  });

  it('Off with an unsettled row still settles', () => {
    expect(steps({ rows: [row()], sights: [sight({ phase: 'merged' })], projects: [project({ on: false })] }))
      .toEqual([{ kind: 'settle', rowId: 1, to: 'done' }]);
    expect(steps({ rows: [row()], sights: [sight({ phase: 'merged' })], projects: [] }))
      .toEqual([{ kind: 'settle', rowId: 1, to: 'done' }]);
  });

  it('a row whose ticket is not started gets no step', () => {
    for (const ticketState of ['open', 'done', 'dropped'] as const) {
      expect(steps({ rows: [row({ ticketState })], sights: [sight({ phase: 'merged' })] }), ticketState).toEqual([]);
    }
  });

  it('an unmeasured sight counts as unseen unless another sight of the pull request is measured', () => {
    expect(steps({ rows: [row({ lastPhase: 'merged' })], sights: [sight({ phase: 'unmeasured' })] })).toEqual([{ kind: 'settle', rowId: 1, to: 'done' }]);
    expect(steps({ rows: [row({ lastPhase: 'merged' })], sights: [sight({ phase: 'unmeasured' }), sight({ source: 'landing', phase: 'open' })] }))
      .toEqual([{ kind: 'observe', rowId: 1, phase: 'open' }]);
  });

  it('files come first, then row steps by row id', () => {
    const out = steps({
      sights: [sight({ pr: 20 })],
      rows: [row({ id: 5, pr: 5, lastPhase: 'merged' }), row({ id: 2, pr: 2, lastPhase: 'closed' })],
    });
    expect(out.map((s) => (s.kind === 'file' ? 'file' : `${s.kind}:${s.rowId}`))).toEqual(['file', 'settle:2', 'settle:5']);
  });
});
