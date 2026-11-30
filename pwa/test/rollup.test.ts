// The fleet rollup's decider (D-6088), skin-independent: what a fleet list rolls up, from the fleet tree, the clock,
// the open session and the per-device preferences. Both skins' lists render its answer
// (`fleet-rollup-render.test.tsx` pins that), so a restyle that drops a rule goes red here AND there.
import { describe, expect, it } from 'vitest';
import { DEAD_LIFECYCLE } from './fleetFixture';
import { withRunBinding } from './runBindingFixture';
import type { FleetSession, RunSummary } from '../../shared/api';
import { fleetTree } from '../src/fleet/fleetTree';
import {
  FIRST_DRAW, NO_ROLLUP_PREFS, ROLLUP_RECENT_MS, landedAdds, nextRollupBoundary, noSessionsCard, noSessionsTitle, operatorAsk,
  prunePrefs, rollupCard, rollupFleet as rollupFleetOf, selectionHolder, splitNoSessions, toggleChildren, toggleProject,
  type CardExtras, type CardRollup, type LastDraw, type RolledRow, type RollupPrefs,
} from '../src/fleet/rollup';
import { fingerprint, type Recorded } from './characterise';

/** W4-U0: every card each `rollupFleet` call of this file's cases rolls up, recorded as `rollupCard`'s own answer
 *  (see `characterise.ts`). */
const cardCalls: Recorded<Parameters<typeof rollupCard>>[] = [];
const rollupFleet = (...args: Parameters<typeof rollupFleetOf>): ReturnType<typeof rollupFleetOf> => {
  const [groups, prefs, now, selectedId] = args;
  for (const g of groups) cardCalls.push({ args: [g, prefs, now, selectedId], json: JSON.stringify(rollupCard(g, prefs, now, selectedId)) });
  return rollupFleetOf(...args);
};
import {
  HOUR, MIN, NOW, answeredByCoordinator, asking, coordinatorFleet, heldByCoordinator, run, sess,
} from './rollupFixture';

const roll = (
  sessions: FleetSession[], runs: RunSummary[] = [], prefs: RollupPrefs = NO_ROLLUP_PREFS,
  now = NOW, selectedId: string | null = null,
): ReadonlyMap<string, CardRollup> => rollupFleet(fleetTree(withRunBinding(sessions, runs), [], runs), prefs, now, selectedId).cards;

const card = (cards: ReadonlyMap<string, CardRollup>, project: string): CardRollup => {
  const c = cards.get(project);
  if (c === undefined) throw new Error(`no card ${project}`);
  return c;
};

/** `[what, depth]` per row: a session by id, a spawn by run, the summary line by its text. */
const shape = (rows: readonly RolledRow[]): [string, number][] => rows.map((r) =>
  r.kind === 'session' ? [r.session.id, r.depth] : r.kind === 'pending' ? [`spawn:${r.run.id}`, r.depth]
    : [`» ${r.text}`, r.depth]);

describe('rollup — projects (rule 2)', () => {
  it('rolls up an inactive project: nothing working, nobody waiting, no change in 30 minutes', () => {
    const c = card(roll([sess('a1', 'project-a'), sess('a2', 'project-a', { status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'dead' })]), 'project-a');
    expect(c.cls).toBe('inactive');
    expect(c.collapsed).toBe(true);
    expect(c.lastActive).toBe(NOW - 5 * HOUR);
  });

  it('keeps a working project open', () => {
    const c = card(roll([sess('b1', 'project-b', { status: 'busy', bucket: 'working' })]), 'project-b');
    expect([c.cls, c.collapsed]).toEqual(['active', false]);
  });

  it('keeps a project open while its last change is inside the 30-minute window, and rolls it up after', () => {
    const quietSince = NOW - 20 * MIN;
    const s = [sess('a1', 'project-a', { bucket: 'done', bucketSince: quietSince, statusUpdatedAt: quietSince })];
    expect(card(roll(s), 'project-a').collapsed).toBe(false);
    expect(card(roll(s, [], NO_ROLLUP_PREFS, quietSince + 31 * MIN), 'project-a').collapsed).toBe(true);
  });

  it('keeps a project with a fault or a strand open', () => {
    const fault = sess('a1', 'project-a', { substrate: { at: NOW - 5 * HOUR, text: 'tmux unanswered' } });
    const strand = sess('d1', 'project-d', { stranded: { at: NOW - 5 * HOUR, reason: 'no account' } });
    const cards = roll([fault, strand]);
    expect(card(cards, 'project-a').cls).toBe('active');
    expect(card(cards, 'project-d').cls).toBe('active');
  });

  it('keeps a project open while a spawn is pending on it', () => {
    const coord = sess('coord', 'project-c');
    const spawn = run(9, 'coord', null, { state: 'planned', dispatchStartedAt: NOW - MIN });
    expect(card(roll([coord], [spawn]), 'project-c').cls).toBe('active');
  });

  it('never rolls up a project holding an operator-facing question, even against a stored collapse', () => {
    const { sessions, runs } = coordinatorFleet(asking());
    // Make everything else quiet, so only the question could keep it open.
    const quiet = sessions.map((s) => (s.id === 'w5' ? s : { ...s, status: 'idle' as const, bucket: 'idle' as const }));
    const prefs: RollupPrefs = { projects: { 'project-c': { collapsed: true, cls: 'active' } }, openChildren: [] };
    const c = card(roll(quiet, runs, prefs), 'project-c');
    expect(c.pinnedOpen).toBe(true);
    expect(c.collapsed).toBe(false);
  });
});

describe('rollup — the operator-facing predicate (rule 1)', () => {
  it('is the ladder\'s attention: an unheld question is, a held or answered one is not', () => {
    expect(operatorAsk(sess('x', 'p', asking()))).toBe(true);
    expect(operatorAsk(sess('x', 'p', heldByCoordinator()))).toBe(false);
    expect(operatorAsk(sess('x', 'p', answeredByCoordinator()))).toBe(false);
    // A killed pane that still carries the dialog flag is dead first (the ladder), never a question.
    expect(operatorAsk(sess('x', 'p', { dialogPending: true, status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'dead' }))).toBe(false);
  });
});

describe('rollup — children (rules 6 and 7)', () => {
  it('folds a coordinator\'s workers into one summary line', () => {
    const { sessions, runs } = coordinatorFleet({});
    const c = card(roll(sessions, runs), 'project-c');
    expect(shape(c.rows)).toEqual([['coord', 0], ['» 5 workers · 2 working · 3 idle', 1]]);
  });

  it('keeps an operator-facing child visible while its siblings fold, and counts it as needs you', () => {
    const { sessions, runs } = coordinatorFleet(asking());
    const c = card(roll(sessions, runs), 'project-c');
    expect(shape(c.rows)).toEqual([
      ['coord', 0], ['» 5 workers · 1 needs you · 2 working · 2 idle', 1], ['w5', 1],
    ]);
  });

  it('does not keep a child visible for a question its coordinator holds', () => {
    const { sessions, runs } = coordinatorFleet(heldByCoordinator());
    const c = card(roll(sessions, runs), 'project-c');
    expect(shape(c.rows)).toEqual([['coord', 0], ['» 5 workers · 3 working · 2 idle', 1]]);
  });

  it('does not keep a child visible for a question its coordinator answered', () => {
    const { sessions, runs } = coordinatorFleet(answeredByCoordinator());
    const c = card(roll(sessions, runs), 'project-c');
    expect(shape(c.rows)).toEqual([['coord', 0], ['» 5 workers · 2 working · 3 idle', 1]]);
  });

  it('counts a hibernated worker as asleep and a pending spawn as spawning', () => {
    const { sessions, runs } = coordinatorFleet({ status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'dead', hibernatedAt: NOW - HOUR });
    const spawn = run(30, 'coord', null, { state: 'planned', dispatchStartedAt: NOW - MIN });
    const c = card(roll(sessions, [...runs, spawn]), 'project-c');
    expect(c.rows[1]).toMatchObject({ kind: 'summary', text: '6 workers · 2 working · 2 idle · 1 asleep · 1 spawning' });
  });

  it('shows every worker under the line once the line is opened', () => {
    const { sessions, runs } = coordinatorFleet(asking());
    const prefs = toggleChildren(NO_ROLLUP_PREFS, 'coord');
    const c = card(roll(sessions, runs, prefs), 'project-c');
    expect(c.rows[1]).toMatchObject({ kind: 'summary', expanded: true });
    expect(shape(c.rows).slice(2).map(([id]) => id).sort()).toEqual(['w1', 'w2', 'w3', 'w4', 'w5']);
    expect(toggleChildren(prefs, 'coord').openChildren).toEqual([]);
  });

  it('keeps the open session visible inside a fold', () => {
    const { sessions, runs } = coordinatorFleet({});
    const c = card(roll(sessions, runs, NO_ROLLUP_PREFS, NOW, 'w3'), 'project-c');
    expect(shape(c.rows)).toEqual([['coord', 0], ['» 5 workers · 2 working · 3 idle', 1], ['w3', 1]]);
  });

  it('leaves a lone child as its own row (D-6089)', () => {
    const coord = sess('coord', 'project-c', { status: 'busy', bucket: 'working' });
    const c = card(roll([coord, sess('w1', 'project-c')], [run(10, 'coord', 'w1')]), 'project-c');
    expect(shape(c.rows)).toEqual([['coord', 0], ['w1', 1]]);
  });
});

describe('rollup — the operator\'s own toggle (rule 4)', () => {
  const quiet = [sess('a1', 'project-a')];
  const busy = [sess('a1', 'project-a', { status: 'busy', bucket: 'working' })];

  it('sticks within the activity class it was made in', () => {
    const opened = toggleProject(NO_ROLLUP_PREFS, card(roll(quiet), 'project-a'), 'project-a');
    expect(card(roll(quiet, [], opened), 'project-a').collapsed).toBe(false);
    // Toggling back to the default removes the entry rather than storing it.
    const closed = toggleProject(opened, card(roll(quiet, [], opened), 'project-a'), 'project-a');
    expect(closed.projects).toEqual({});
  });

  it('is dropped when the class changes, so the default applies again', () => {
    const opened = toggleProject(NO_ROLLUP_PREFS, card(roll(quiet), 'project-a'), 'project-a');
    // The project wakes up: the stored "open while inactive" no longer applies…
    const woken = rollupFleet(fleetTree(busy, [], []), opened, NOW, null);
    expect(woken.cards.get('project-a')?.collapsed).toBe(false);
    const pruned = prunePrefs(opened, woken, new Set(['a1']));
    expect(pruned?.projects).toEqual({});
    // …and once it is quiet again, it rolls up by default.
    expect(card(roll(quiet, [], pruned ?? opened), 'project-a').collapsed).toBe(true);
  });

  it('a collapse of an active project does not survive it going quiet and waking again', () => {
    const shut = toggleProject(NO_ROLLUP_PREFS, card(roll(busy), 'project-a'), 'project-a');
    expect(card(roll(busy, [], shut), 'project-a').collapsed).toBe(true);
    const asleep = rollupFleet(fleetTree(quiet, [], []), shut, NOW, null);
    const pruned = prunePrefs(shut, asleep, new Set(['a1'])) ?? shut;
    expect(card(roll(busy, [], pruned), 'project-a').collapsed).toBe(false);
  });

  it('does nothing on a project held open by a question', () => {
    const { sessions, runs } = coordinatorFleet(asking());
    const c = card(roll(sessions, runs), 'project-c');
    expect(toggleProject(NO_ROLLUP_PREFS, c, 'project-c')).toBe(NO_ROLLUP_PREFS);
  });

  it('prunes nothing when nothing changed, and drops opened lines whose coordinator left', () => {
    const r = rollupFleet(fleetTree(quiet, [], []), NO_ROLLUP_PREFS, NOW, null);
    expect(prunePrefs(NO_ROLLUP_PREFS, r, new Set(['a1']))).toBeNull();
    const withGone = toggleChildren(NO_ROLLUP_PREFS, 'gone-coord');
    expect(prunePrefs(withGone, r, new Set(['a1']))?.openChildren).toEqual([]);
  });
});

describe('rollup — the fixes after review (D-6088)', () => {
  it('puts needs you straight after the total, and hands the line over as parts so a wrap never splits a count', () => {
    const { sessions, runs } = coordinatorFleet(asking());
    const line = card(roll(sessions, runs), 'project-c').rows[1];
    expect(line).toMatchObject({ kind: 'summary' });
    if (line?.kind !== 'summary') throw new Error('no summary line');
    expect(line.parts).toEqual([
      { n: 5, word: 'workers' }, { n: 1, word: 'needs you' }, { n: 2, word: 'working' }, { n: 2, word: 'idle' },
    ]);
    expect(line.text).toBe(line.parts.map((p) => `${p.n} ${p.word}`).join(' · '));
  });

  it('opens a quiet project that holds the open session (a deep link or a jump lands on a visible row)', () => {
    const quiet = [sess('q1', 'project-q', { statusUpdatedAt: NOW - 3 * HOUR, bucketSince: NOW - 3 * HOUR })];
    const c = card(roll(quiet, [], NO_ROLLUP_PREFS, NOW, 'q1'), 'project-q');
    expect([c.cls, c.collapsed]).toEqual(['inactive', false]);
    // The operator may still roll it up on purpose, and that collapse is kept.
    const shut = toggleProject(NO_ROLLUP_PREFS, c, 'project-q');
    expect(card(roll(quiet, [], shut, NOW, 'q1'), 'project-q').collapsed).toBe(true);
    // Without the open session the default rolls it up again.
    expect(card(roll(quiet, [], NO_ROLLUP_PREFS, NOW, null), 'project-q').collapsed).toBe(true);
  });

  it('drops a stored toggle for a project the fresh frame no longer carries', () => {
    const quiet = [sess('a1', 'project-a')];
    const opened = toggleProject(NO_ROLLUP_PREFS, card(roll(quiet), 'project-a'), 'project-a');
    const gone = rollupFleet(fleetTree([sess('b1', 'project-b')], [], []), opened, NOW, null);
    expect(prunePrefs(opened, gone, new Set(['b1']))?.projects).toEqual({});
  });

  it('names the next instant a project leaves the 30-minute window, and none in a quiet fleet', () => {
    const a = sess('a1', 'project-a', { statusUpdatedAt: NOW - 29 * MIN, bucketSince: NOW - 29 * MIN });
    const b = sess('b1', 'project-b', { statusUpdatedAt: NOW - 10 * MIN, bucketSince: NOW - 10 * MIN });
    expect(nextRollupBoundary([a, b], NOW)).toBe(NOW - 29 * MIN + ROLLUP_RECENT_MS);
    expect(nextRollupBoundary([sess('q', 'project-q')], NOW)).toBeNull();
  });
});

// Delegation broker wave 4, PR2 Task 2.6 counted delegated work beside workers. A delegation row is no row of the fleet list
// any more (D-8782), so the rollup folds workers only and its summary line names workers only.
describe('rollup — a coordinator\'s fold line names workers only (D-8782)', () => {
  const coordFleet = (workers: number) => {
    const coord = sess('coord', 'project-c', { role: 'coordinator', status: 'busy', bucket: 'working', bucketSince: NOW - 4 * HOUR });
    const kids = Array.from({ length: workers }, (_, i) => sess(`w${i + 1}`, 'project-c', { role: 'child', status: 'busy', bucket: 'working' }));
    return { sessions: [coord, ...kids], runs: kids.map((k, i) => run(10 + i, 'coord', k.id)) };
  };
  const rolled = (sessions: FleetSession[], runs: RunSummary[], prefs: RollupPrefs = NO_ROLLUP_PREFS) =>
    card(rollupFleetOf(fleetTree(withRunBinding(sessions, runs), [], runs, {}), prefs, NOW, null).cards, 'project-c');
  const kinds = (rows: readonly RolledRow[]): [string, number][] => rows.map((r) =>
    r.kind === 'session' ? [r.session.id, r.depth] : r.kind === 'summary' ? [`» ${r.text}`, r.depth] : [r.kind, r.depth]);

  it('one worker is not folded; the worker stays visible, as it does today', () => {
    const { sessions, runs } = coordFleet(1);
    expect(kinds(rolled(sessions, runs).rows)).toEqual([['coord', 0], ['w1', 1]]);
  });

  it('W4-U25 (D-8782): two workers fold into one line that says `workers`, and no `delegated` or `worktrees`', () => {
    const { sessions, runs } = coordFleet(2);
    const folded = rolled(sessions, runs);
    expect(kinds(folded.rows)).toEqual([['coord', 0], ['» 2 workers · 2 working', 1]]);
    const open = rolled(sessions, runs, toggleChildren(NO_ROLLUP_PREFS, 'coord'));
    expect(kinds(open.rows)).toEqual([['coord', 0], ['» 2 workers · 2 working', 1], ['w1', 1], ['w2', 1]]);
  });
});

describe('W4-U0: today\'s rollup, characterised before delegation rows (delegation broker wave 4)', () => {
  it('every card above rolls up to the JSON captured on main', () => {
    expect(cardCalls.length).toBeGreaterThan(0);
    expect(cardCalls.map((c) => fingerprint(c.json))).toMatchInlineSnapshot(`
      [
        "2cf67cab285f644e",
        "ebff0a98d1494cff",
        "f84f139e7d8184f5",
        "8ad56df825fe952f",
        "0785f014ee28c421",
        "78be0d2064687105",
        "46ff33042889ab95",
        "2ec1a359b8762d4b",
        "dd9faa314da8cad1",
        "3dec1d5ad667342b",
        "e10e69de7221659a",
        "dd9faa314da8cad1",
        "dc3ffe4ac590b343",
        "ada7cc4e6425256f",
        "cd768f23ce4e4491",
        "96583849e0742020",
        "e01d68057860dde2",
        "77d4325fa46267fb",
        "77d4325fa46267fb",
        "e01d68057860dde2",
        "f3f974cdf64aa3d3",
        "e01d68057860dde2",
        "91c4bf14c867f7d3",
        "3625e119286bb59e",
        "745aff972d7b28ec",
        "91c4bf14c867f7d3",
        "3dec1d5ad667342b",
        "745aff972d7b28ec",
        "3dec1d5ad667342b",
        "a58d77270dc9c668",
        "1475cb018d5b264a",
        "b8a32d15551df000",
        "e01d68057860dde2",
        "eb49fdde2ff397aa",
      ]
    `);
  });

  it('W4-U23: with no delegation rows, every card above rolls up to the identical JSON', () => {
    expect(cardCalls.length).toBeGreaterThan(0);
    for (const c of cardCalls) {
      expect(c.args[0].rows.filter((r) => r.kind !== 'session' && r.kind !== 'pending')).toEqual([]);
      expect(JSON.stringify(rollupCard(...c.args))).toBe(c.json);
    }
  });
});

// Desktop polish wave 206: the projects with no sessions, the one rule both skins' lists read (`splitNoSessions`).
describe('rollup — the projects with no sessions (wave 206)', () => {
  const NONE: CardExtras = { landingLine: false, adding: false };
  /** The tree over `sessions` and `runs`, with `known` projects that may have no row at all. */
  const tree = (sessions: FleetSession[], known: string[], runs: RunSummary[] = []) =>
    fleetTree(withRunBinding(sessions, runs), known, runs);
  const split = (
    sessions: FleetSession[], known: string[], runs: RunSummary[] = [],
    extras: (p: string) => CardExtras = () => NONE, selectedId: string | null = null,
  ): { listed: string[]; noSessions: string[] } => {
    const s = splitNoSessions(tree(sessions, known, runs), extras, selectedId);
    return { listed: s.listed.map((g) => g.project), noSessions: s.noSessions.map((g) => g.project) };
  };

  it('no rows: a known project with no session row goes into the section', () => {
    expect(split([sess('a1', 'project-a')], ['project-a', 'project-e'])).toEqual({ listed: ['project-a'], noSessions: ['project-e'] });
  });

  it('one row: a project with one session row stays in the list, however quiet', () => {
    const quiet = sess('e1', 'project-e', { status: 'dead', lifecycle: DEAD_LIFECYCLE, bucket: 'dead' });
    expect(split([quiet], ['project-e']).noSessions).toEqual([]);
  });

  it('a pending spawn: a project whose only row is a spawn being dispatched stays in the list', () => {
    // A spawn whose coordinator is not a row of the fleet is drawn on the run's own project (`runCard`): its only row.
    const spawn = run(9, 'coord-gone', null, { project: 'project-p', state: 'planned', dispatchStartedAt: NOW - MIN });
    const card = tree([], ['project-p'], [spawn]).find((g) => g.project === 'project-p')!;
    expect([card.sessions.length, card.rows.map((r) => r.kind)]).toEqual([0, ['pending']]);
    expect(noSessionsCard(card, NONE, null)).toBe(false);
    expect(split([], ['project-p'], [spawn]).noSessions).toEqual([]);
  });

  it('an open landing entry: a project with no rows but a landing block stays in the list', () => {
    const extras = (p: string): CardExtras => ({ landingLine: p === 'project-e', adding: false });
    expect(split([], ['project-e', 'project-f'], [], extras)).toEqual({ listed: ['project-e'], noSessions: ['project-f'] });
  });

  it('a programme box: a coordinator with an open run keeps its project in the list', () => {
    const { sessions, runs } = coordinatorFleet({});
    expect(split(sessions, ['project-c', 'project-e'], runs)).toEqual({ listed: ['project-c'], noSessions: ['project-e'] });
  });

  it('a released row: a project whose only row is in its Released fold stays in the list', () => {
    const released = sess('r1', 'project-r', {
      bucket: 'idle', releasedFrom: { runId: 1, program: 'port-api', programTitle: null, claimedBy: 'coord', closedAt: NOW - HOUR, child: true },
    });
    const t = tree([released], ['project-r']);
    expect(t[0]!.released.map((s) => s.id)).toEqual(['r1']);
    expect(split([released], ['project-r']).noSessions).toEqual([]);
  });

  it('an elsewhere line: a project whose workspaces render under another project stays in the list', () => {
    const away = sess('b1', 'project-b', { role: 'child', boardProject: 'project-a' });
    const t = tree([away], ['project-a', 'project-b']);
    expect(t.find((g) => g.project === 'project-b')!.elsewhere).toEqual([{ project: 'project-a', count: 1 }]);
    expect(split([away], ['project-a', 'project-b']).noSessions).toEqual([]);
  });

  it('an abroad line: a project that is the home of a run working elsewhere stays in the list', () => {
    const { sessions, runs } = coordinatorFleet({});
    const homed = runs.map((r) => ({ ...r, homeProject: 'project-h' }));
    const t = tree(sessions, ['project-c', 'project-h'], homed);
    expect(t.find((g) => g.project === 'project-h')!.abroad.length).toBeGreaterThan(0);
    expect(split(sessions, ['project-c', 'project-h'], homed).noSessions).toEqual([]);
  });

  it('the add in flight: a project whose + is being dispatched stays in the list', () => {
    const extras = (p: string): CardExtras => ({ landingLine: false, adding: p === 'project-e' });
    expect(split([], ['project-e'], [], extras).noSessions).toEqual([]);
  });

  it('archived rows only: a project whose rows are all archived goes into the section', () => {
    const gone = sess('z1', 'project-z', { archivedAt: Math.floor((NOW - HOUR) / 1000) });
    const t = tree([gone], ['project-z']);
    expect(t[0]!.archived.map((s) => s.id)).toEqual(['z1']);
    expect(split([gone], ['project-z']).noSessions).toEqual(['project-z']);
  });

  const gone = sess('z1', 'project-z', { archivedAt: Math.floor((NOW - HOUR) / 1000) });
  const live = sess('z2', 'project-z');
  const at = (sessions: FleetSession[], selectedId: string | null, last: LastDraw, hand: string | null = null): string[] =>
    splitNoSessions(tree(sessions, ['project-z']), () => NONE, selectedId, last, new Set(hand === null ? [] : [hand]))
      .noSessions.map((g) => g.project);
  const drawn = (selectedId: string | null, holder: string | null, section: string[]): LastDraw =>
    ({ selectedId, holder, section: new Set(section) });

  it('the selected row (D-6090): a card that held the same open session on the last draw stays where it was drawn', () => {
    // In the list, the row read is archived under the operator: the card stays in the list.
    expect(at([gone], 'z1', drawn('z1', 'project-z', []))).toEqual([]);
    // In the section (the operator opened its row there), a session starts in it: it stays in the section.
    expect(at([gone, live], 'z1', drawn('z1', 'project-z', ['project-z']))).toEqual(['project-z']);
    // Once the selection leaves, the rule alone places it, whatever its last place.
    expect(at([gone], 'other', drawn('z1', 'project-z', []))).toEqual(['project-z']);
    expect(at([gone, live], null, drawn('z1', 'project-z', ['project-z']))).toEqual([]);
  });

  it('the selected row (review 4380 F1): a card that did not hold the same open session on the last draw is drawn in the list', () => {
    // A first draw, a deep link.
    expect(at([gone], 'z1', FIRST_DRAW)).toEqual([]);
    // The selection arrived before its row: the last draw had the same id open but no card holding it.
    expect(at([gone], 'z1', drawn('z1', null, ['project-z']))).toEqual([]);
    // Another session was open on the last draw.
    expect(at([gone], 'z1', drawn('a1', 'project-a', ['project-z']))).toEqual([]);
    // Review 4384 E1: the card sat in the open section holding z1, and the selection moved to z2 in the same card with no
    // press: the card held the open session last draw, but not this one, so it is drawn in the list.
    expect(at([gone, live], 'z2', drawn('z1', 'project-z', ['project-z']))).toEqual([]);
    expect(selectionHolder(tree([gone], ['project-z']), 'z1')).toBe('project-z');
    expect(selectionHolder(tree([gone], ['project-z']), 'nobody')).toBeNull();
  });

  it('the hand (review 4380 F2, F3): a card the operator\'s focus or open sheet is on stays where it was drawn, first of the holds', () => {
    // In the section, a session starts in it: it stays.
    expect(at([gone, live], null, drawn(null, null, ['project-z']), 'project-z')).toEqual(['project-z']);
    // In the list, its last source goes: it stays.
    expect(at([gone], null, drawn(null, null, []), 'project-z')).toEqual([]);
    // Over the selection: the operator opened its row in the section, so the selection arrives with the hand on it.
    expect(at([gone], 'z1', drawn(null, null, ['project-z']), 'project-z')).toEqual(['project-z']);
    // A hand on another card holds nothing here.
    expect(at([gone, live], null, drawn(null, null, ['project-z']), 'project-a')).toEqual([]);
  });

  it('the hand on two cards (review 4387 F2): the card a press is down on is held beside the card the hand was on', () => {
    // project-y lost its last live row under the hand, in the list; project-z, in the section, gained one under the press.
    const t = tree([sess('y1', 'project-y', { archivedAt: Math.floor((NOW - HOUR) / 1000) }), gone, live], ['project-y', 'project-z']);
    const both = splitNoSessions(t, () => NONE, null, drawn(null, null, ['project-z']), new Set(['project-y', 'project-z']));
    expect([both.listed.map((g) => g.project), both.noSessions.map((g) => g.project)]).toEqual([['project-y'], ['project-z']]);
    // Once the tap lands on project-z, the hand is there alone: project-y goes by its sources.
    const after = splitNoSessions(t, () => NONE, null, drawn(null, null, ['project-z']), new Set(['project-z']));
    expect([after.listed.map((g) => g.project), after.noSessions.map((g) => g.project).sort()]).toEqual([[], ['project-y', 'project-z']]);
  });

  it('the count (review 4380 A3): only the section\'s cards that hold nothing live are counted', () => {
    const s = splitNoSessions(tree([gone, live], ['project-f', 'project-z']), () => NONE, null, drawn(null, null, ['project-z']),
      new Set(['project-z']));
    expect([s.noSessions.map((g) => g.project).sort(), s.quiet]).toEqual([['project-f', 'project-z'], 1]);
  });

  it('the add\'s bridge ends when its card first draws a live row', () => {
    const t = tree([live], ['project-e', 'project-z']);
    expect(landedAdds(t, new Set(['project-e', 'project-z']))).toEqual(['project-z']);
    expect(landedAdds(t, new Set())).toEqual([]);
  });

  it('leaves and comes back: the section follows the sources, and the list keeps the tree\'s order', () => {
    const known = ['project-a', 'project-e', 'project-f'];
    expect(split([], known).noSessions).toEqual(['project-a', 'project-e', 'project-f']);
    expect(split([sess('e1', 'project-e')], known)).toEqual({ listed: ['project-e'], noSessions: ['project-a', 'project-f'] });
    expect(split([], known).listed).toEqual([]);
  });

  it('the title names what the section holds and how many', () => {
    expect(noSessionsTitle(1)).toBe('1 project with no sessions');
    expect(noSessionsTitle(12)).toBe('12 projects with no sessions');
    expect(noSessionsTitle(2, 0)).toBe('2 projects with no sessions');
  });

  it('the title never says a false number (review 4384 T1): cards a hold keeps with something live are named apart', () => {
    // At zero quiet: the only card is held there with something live.
    expect(noSessionsTitle(0, 1)).toBe('1 project in use');
    expect(noSessionsTitle(0, 2)).toBe('2 projects in use');
    // At a mixed count.
    expect(noSessionsTitle(1, 1)).toBe('1 project with no sessions, 1 in use');
    expect(noSessionsTitle(3, 2)).toBe('3 projects with no sessions, 2 in use');
  });
});
