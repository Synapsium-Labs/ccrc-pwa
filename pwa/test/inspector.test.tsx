// The inspector's shared sections (W2 Task S8, D-5474; spec §5.1 and §5.3, Inspector). Refined's rail, which placed them
// until the session overview card, is gone (wave F); the card places them now.
//
// RED FIRST, and what each case catches:
//   the column keeps the task strip at 1600 ............................... "…one instance per width"
//   `useInspectorSession` reads the id from a prop the frame never passes .. "…nothing off a session route"
//   the section ignores `tasksTouchedAt` (D-5372 lost at >=1600) ............ "…a stale plan is a plan left open"
//   the model and effort doors named by their value alone .................. "…named by their field"
//   the routing tail's nowrap rule removed from inspector.css ................ "…its rule is nowrap"
//   "set effort" typed again in routingLine.ts or the header (C12 item 1) ... "…the header chip's, written once"
//   the rail's strip handed the card section's clock, frozen (wave 223) ...... "the rail's Mail section (no fold) leaves the strip…"
//   the idle clock's old tick on the render mail arrives in (wave 223) ....... "the first commit after mail arrives reads…"
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  MAIL_GATE_HELD_COUNT, MAIL_GATE_HELD_MS, TASKS_STALE_MS, type AccountUsage, type FleetSession, type MailSummary, type TaskItem,
} from '../../shared/api';
import {
  HelpersSection, HistorySection, InspectorSections, LaneSection, MailSection, PrSection, RoutingSection, TasksSection,
} from '../src/inspector/InspectorSections';
import { FEWER_LABEL, OVERVIEW_ROWS, SEE_ALL_LABEL } from '../src/inspector/overviewWords';
import { setSectionFolded } from '../src/inspector/sectionFold';
import { navigate } from '../src/lib/router';
import { clearScreenCache, laneModelsKey, put } from '../src/lib/screenCache';
import { routeView } from '../src/session/routeView';
import { routingLine } from '../src/session/routingLine';
import { SessionScreen } from '../src/screens/SessionScreen';
import { SkinSetProvider } from '../src/skins/frame';
import { INSTRUMENT_SET } from '../src/skins/instrument/parts';
import { REFINED_SET } from '../src/skins/refined/parts';
import { createFleetStore, useFleetStore } from '../src/stores/fleet';
import { createSessionStore, getSessionStore } from '../src/stores/session';
import { fleetSession } from './fleetFixture';

const SRC = path.join(import.meta.dirname, '..', 'src');

/** A viewport `width` px wide: every `(min-width: Npx)` answers from it, a `max-width` from it too. */
function stubWidth(width: number): void {
  vi.stubGlobal('matchMedia', (q: string) => {
    const min = /min-width:\s*(\d+(?:\.\d+)?)px/.exec(q);
    const max = /max-width:\s*(\d+(?:\.\d+)?)px/.exec(q);
    const matches = (min === null || width >= Number(min[1])) && (max === null || width <= Number(max[1]))
      && !q.includes('pointer: coarse');
    return {
      matches, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    };
  });
}

const ID = 'lane-a-project-a-quiet-basin';
const task = (id: string, subject: string, status: TaskItem['status']): TaskItem => ({
  id, subject, description: `why ${subject}`, activeForm: `doing ${subject}`, status,
});
const PLAN: TaskItem[] = [task('1', 'write the spec', 'completed'), task('2', 'build the rail', 'in_progress'), task('3', 'ship it', 'pending')];
const MAIL: MailSummary[] = [{
  id: 1, deliveryId: 1, at: Date.now() - 30_000, fromId: 'coordinator', toId: ID, runId: 3, kind: 'question',
  subject: 'rebase before you start?', artifacts: [], state: 'delivered', attempts: 0, lastError: null,
  lastGate: null, gateCount: 0, gateSince: null, gateAt: null,
} as MailSummary];
const ROW: FleetSession = fleetSession({
  id: ID, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workspace: 'quiet-basin', model: 'model-x',
  effort: 'high',
  pr: { phase: 'open', number: 123, url: null, title: null, checks: 'pass', checkNames: null, ahead: 1, reason: null,
    checkedAt: Date.now(), mergedAt: null, retryAt: null },
});
const USAGE: AccountUsage = {
  wrapper: 'lane-a', five: 12, seven: 64, ts: null, fiveResetAt: null, sevenResetAt: null, fiveRolledOver: false,
  sevenRolledOver: false, disabled: false, authDead: false,
} as AccountUsage;

function seed(): void {
  useFleetStore.setState({
    sessions: [ROW], usage: [USAGE],
    roster: [{ id: 'lane-a', label: 'Lane A', hue: 'acct-1', homeAble: true } as never],
  });
  const store = getSessionStore(ID);
  act(() => {
    store.getState().apply({ type: 'tasks', tasks: PLAN });
    store.getState().apply({ type: 'mail', mail: MAIL });
  });
}

function goTo(p: string): void {
  act(() => navigate(p));
}

beforeEach(() => {
  seed();
});
afterEach(() => {
  cleanup();
  clearScreenCache(); // a seeded lane read never leaks into the next case, whichever way this one ended
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('the inspector sections', () => {
  it('each section renders from the session store and the fleet row, and nothing off a session route', () => {
    stubWidth(1920);
    goTo(`/s/${ID}`);
    const { container, unmount } = render(<InspectorSections />);
    const section = (id: string): HTMLElement => {
      const el = container.querySelector<HTMLElement>(`[data-section='${id}']`);
      expect(el, id).not.toBeNull();
      return el!;
    };
    // From the session store.
    expect(within(section('tasks')).getByText('build the rail')).toBeInTheDocument();
    expect(within(section('mail')).getByText('rebase before you start?')).toBeInTheDocument();
    // From the fleet row.
    expect(section('pr').textContent).toContain('#123');
    expect(section('pr').querySelector("[data-command='session-pr']")).not.toBeNull();
    expect(within(section('routing')).getByText('model-x')).toBeInTheDocument();
    expect(within(section('routing')).getByText('high')).toBeInTheDocument();
    expect(section('routing').querySelector("[data-command='session-model']")).not.toBeNull();
    expect(section('routing').querySelector("[data-command='session-effort']")).not.toBeNull();
    // The lane: one meter, the binding (7d) window, its name in mono.
    expect(section('lane').querySelectorAll('.meter')).toHaveLength(1);
    expect(section('lane').querySelector('.insp-lane-name')?.textContent).toBe('Lane A');
    expect(section('lane').textContent).toContain('64%');
    expect(section('history').querySelector("[data-command='open-history']")).not.toBeNull();
    unmount();

    // Off a session route, every section renders nothing; a route with a param of its own is not a session either.
    for (const p of ['/runs', '/settings/nope']) {
      goTo(p);
      for (const S of [TasksSection, MailSection, PrSection, RoutingSection, LaneSection, HistorySection]) {
        const r = render(<S />);
        expect(r.container.innerHTML, `${p} ${S.name}`).toBe('');
        r.unmount();
      }
      const all = render(<InspectorSections />);
      expect(all.container.innerHTML, p).toBe('');
      all.unmount();
    }
  });

  it("the lane's reading is the fleet store's own read of the accounts, kept across a malformed answer", async () => {
    let answer: unknown = { accounts: [USAGE], projected: null, roster: [] };
    const fleet = createFleetStore({ fetchAccounts: async () => answer as never });
    expect(fleet.getState().usage).toBeNull();
    await fleet.getState().refreshAccounts();
    expect(fleet.getState().usage).toEqual([USAGE]);
    answer = { projected: null, roster: [] };
    await fleet.getState().refreshAccounts();
    expect(fleet.getState().usage).toEqual([USAGE]);
  });

  it('the tasks section is always expanded', () => {
    stubWidth(1920);
    goTo(`/s/${ID}`);
    const { container } = render(<TasksSection />);
    // Every task, completed ones included, with its description, and no control that folds them.
    for (const t of PLAN) {
      expect(screen.getByText(t.subject)).toBeInTheDocument();
      expect(screen.getByText(t.description)).toBeInTheDocument();
    }
    expect(container.querySelector('[aria-expanded]')).toBeNull();
    // The terminal's order: running, then left, then done.
    expect([...container.querySelectorAll('.insp-task-subject')].map((e) => e.textContent))
      .toEqual(['build the rail', 'ship it', 'write the spec']);
  });

  it('a stale plan is a plan left open (D-5372): its age, "open", no running mark; a fresh one names its running work', () => {
    stubWidth(1920);
    goTo(`/s/${ID}`);
    const store = getSessionStore(ID);
    // Fresh: the running task's activeForm heads the plan, and its row says running.
    act(() => store.getState().apply({ type: 'tasks', tasks: PLAN, touchedAt: Date.now() - 60_000 }));
    let r = render(<TasksSection />);
    expect(r.container.querySelector('.insp-tasks-head')?.textContent).toBe('doing build the rail');
    expect(r.container.textContent).toContain('(running)');
    expect(r.container.textContent).not.toContain('untouched');
    r.unmount();

    // Stale: nothing has written the list for longer than TASKS_STALE_MS.
    act(() => store.getState().apply({ type: 'tasks', tasks: PLAN, touchedAt: Date.now() - TASKS_STALE_MS - 3_600_000 }));
    r = render(<TasksSection />);
    expect(r.container.querySelector('.insp-tasks-head')?.textContent).toBe('Plan · untouched 7h');
    expect(r.container.textContent).not.toContain('running');
    expect(r.container.textContent).not.toContain('doing build the rail');
    expect(r.container.textContent).toContain('(open)');
    expect(r.container.querySelector("[data-section='tasks'] .insp-tasks")?.getAttribute('data-stale')).toBe('true');
    r.unmount();
  });

  it('the model and effort doors are named by their field, not by their value alone', () => {
    stubWidth(1920);
    goTo(`/s/${ID}`);
    render(<RoutingSection />);
    expect(screen.getByRole('button', { name: 'Model: model-x, change' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Effort: high, change' })).toBeInTheDocument();
  });

  it("an unread or inert door keeps its old name, and shows a word its name says", () => {
    stubWidth(1920);
    goTo(`/s/${ID}`);
    const named = (name: string): void => {
      const door = screen.getByRole('button', { name });
      expect(name, door.textContent ?? '').toContain(door.textContent ?? '\u0000');
    };
    act(() => useFleetStore.setState({ sessions: [{ ...ROW, model: null, effort: null }] }));
    let r = render(<RoutingSection />);
    named('Model: not read yet, change');
    named('Effort: set effort, change');
    r.unmount();
    act(() => useFleetStore.setState({
      sessions: [{ ...ROW, route: { fields: { effort: 'max' }, degraded: null, inert: ['effort'], unreadable: [] } }],
    }));
    r = render(<RoutingSection />);
    named('Effort: set by the lane, change');
    r.unmount();
  });
});

/** A session id the `seed()` never fills: its store holds no tasks and no mail. */
const BARE = 'lane-a-project-a-calm-ridge';
const sectionIds = (container: HTMLElement): string[] =>
  [...container.querySelectorAll('[data-section]')].map((e) => e.getAttribute('data-section')!);

describe('a section with nothing to show renders nothing (desktop polish T3d, D-6334)', () => {
  it('an empty Tasks, Mail or PR section does not render', () => {
    stubWidth(1920);
    goTo(`/s/${BARE}`);
    const workspaceNoPr = fleetSession({
      id: BARE, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workspace: 'calm-ridge', model: 'model-x',
      effort: 'high',
      pr: { phase: 'none', number: null, url: null, title: null, checks: 'none', checkNames: null, ahead: 0,
        reason: null, checkedAt: null, mergedAt: null, retryAt: null } as never,
    });
    const mainCheckout = fleetSession({
      id: BARE, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workspace: null, model: 'model-x',
      effort: 'high',
    });
    // A workspace row the PR sweep has not read at all carries no PR object (`FleetSession.pr` is nullable).
    const workspaceNullPr = { ...workspaceNoPr, pr: null };
    // A branch with no commits past its base has no PR yet either: like `none`, it draws nothing (desktop polish wave 229,
    // review fix round 1: the operator removed "Open PR" on purpose).
    const workspaceNoCommits = { ...workspaceNoPr, pr: { ...workspaceNoPr.pr!, phase: 'no-commits' as const } };
    for (const row of [workspaceNoPr, workspaceNullPr, workspaceNoCommits, mainCheckout]) {
      act(() => useFleetStore.setState({ sessions: [row] }));
      const { container, unmount } = render(<InspectorSections />);
      for (const id of ['tasks', 'mail', 'pr']) {
        expect(container.querySelector(`[data-section='${id}']`), `${row.workspace} ${id}`).toBeNull();
      }
      for (const words of ['No plan', 'No mail', 'Not read yet', 'No PR']) {
        expect(container.textContent, words).not.toContain(words);
      }
      unmount();
    }
  });

  it('a row whose pr is absent renders no PR section and does not throw', () => {
    stubWidth(1920);
    goTo(`/s/${BARE}`);
    // The fleet wire is a cast, so a frame can omit `pr`; the header's cap tolerates that, and so must the rail.
    const noPr = { ...ROW, id: BARE, pr: undefined } as unknown as FleetSession;
    act(() => useFleetStore.setState({ sessions: [noPr] }));
    const { container } = render(<InspectorSections />);
    expect(container.querySelector("[data-section='pr']")).toBeNull();
    expect(container.querySelector("[data-section='history']")).not.toBeNull();
  });

  // Desktop polish wave 229, review fix round 1 (F3): the header's PR door, which drew every PR state, is gone, so a PR
  // state with no number that the console has not read yet (`unchecked`) or could not read (`unknown`) is drawn here, as
  // one row: the sheet's own words (with the reason and the retry time for a failed read) and its action, a door that
  // opens the PR sheet, where Check now and Retry live. A failed read that kept its last number draws the cap as before.
  describe('a PR with no number that is not read yet, or could not be read', () => {
    const noNumber = (pr: Partial<NonNullable<FleetSession['pr']>>): FleetSession => fleetSession({
      id: BARE, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workspace: 'calm-ridge', model: 'model-x',
      effort: 'high',
      pr: { phase: 'unchecked', number: null, url: null, title: null, checks: null, checkNames: null, ahead: 0,
        reason: null, checkedAt: null, mergedAt: null, retryAt: null, ...pr } as never,
    });
    const prSection = (row: FleetSession): HTMLElement => {
      stubWidth(1920);
      goTo(`/s/${BARE}`);
      act(() => useFleetStore.setState({ sessions: [row] }));
      const { container } = render(<InspectorSections />);
      const section = container.querySelector<HTMLElement>("[data-section='pr']");
      expect(section, 'the PR section is drawn').not.toBeNull();
      return section!;
    };

    it('not checked yet: one row, its words and a Check door that opens the PR sheet', () => {
      const section = prSection(noNumber({ phase: 'unchecked' }));
      const row = section.querySelector<HTMLElement>('.insp-pr')!;
      expect(row.querySelector('.keycap--pr'), 'no numberless cap').toBeNull();
      expect(row.querySelector('.insp-pr-words')?.textContent).toBe('Pull request: not checked yet.');
      const door = within(row).getByRole('button', { name: 'Check' });
      expect(door.getAttribute('data-command')).toBe('session-pr');
      expect(door, 'the door is described by the words').toHaveAccessibleDescription('Pull request: not checked yet.');
    });

    it('a failed read: one row, its reason and retry time, and a Retry door that opens the PR sheet', () => {
      const section = prSection(noNumber({ phase: 'unknown', reason: 'rate-limit', retryAt: Date.now() + 12 * 60_000 }));
      const row = section.querySelector<HTMLElement>('.insp-pr')!;
      const words = row.querySelector('.insp-pr-words')?.textContent ?? '';
      expect(words).toContain('GitHub is rate-limiting this token.');
      expect(words).toMatch(/Retrying in 1[12]m\./);
      const door = within(row).getByRole('button', { name: 'Retry' });
      expect(door.getAttribute('data-command')).toBe('session-pr');
      expect(door).toHaveAccessibleDescription(words);
    });

    it('a failed read whose reason was not kept still says so, with its Retry door', () => {
      const section = prSection(noNumber({ phase: 'unknown', reason: null }));
      expect(section.querySelector('.insp-pr-words')?.textContent).toContain('the reason was not kept');
      expect(within(section).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    });

    it("the row's door is a 44 px target however short its word", () => {
      const css = readFileSync(path.join(SRC, 'inspector/inspector.css'), 'utf8');
      expect(css).toMatch(/\.insp-pr \.insp-link\s*\{[^}]*min-width:\s*var\(--tap-min\);/);
      expect(css).toMatch(/\.insp-link\s*\{[^}]*min-height:\s*var\(--tap-min\);/);
    });

    it('a failed read that kept its last number draws the cap, as before, and no Retry row', () => {
      const section = prSection(noNumber({ phase: 'unknown', reason: 'offline', number: 77 }));
      expect(section.querySelector('.keycap--pr')?.textContent).toContain('#77');
      expect(section.querySelector('.insp-pr-words')).toBeNull();
      expect(within(section).queryByRole('button', { name: 'Retry' })).toBeNull();
    });
  });

  it('History renders alone when nothing else has content', () => {
    stubWidth(1920);
    goTo(`/s/${BARE}`);
    // No fleet row yet (a deep link), no tasks, no mail, no usage reading.
    act(() => useFleetStore.setState({ sessions: [], usage: null }));
    let r = render(<InspectorSections />);
    expect(sectionIds(r.container)).toEqual(['history']);
    r.unmount();

    // A main checkout with a row: what runs is content, so Routing joins History and nothing else does.
    act(() => useFleetStore.setState({
      sessions: [fleetSession({ id: BARE, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', model: 'model-x', effort: 'high' })],
      usage: [],
    }));
    r = render(<InspectorSections />);
    expect(sectionIds(r.container)).toEqual(['routing', 'history']);
    r.unmount();
  });

  it('the lane section renders only with a reading', () => {
    stubWidth(1920);
    goTo(`/s/${ID}`);
    // The last shape has a reading for this lane but no figure in either window, so no window binds (`bindingWindow`).
    const unmeasured = [{ ...USAGE, five: null, seven: null }];
    for (const usage of [null, [{ ...USAGE, wrapper: 'lane-b' }], [], unmeasured] as (AccountUsage[] | null)[]) {
      act(() => useFleetStore.setState({ usage }));
      const r = render(<LaneSection />);
      expect(r.container.querySelector("[data-section='lane']"), JSON.stringify(usage)).toBeNull();
      expect(r.container.textContent).not.toMatch(/not read yet|No usage/i);
      r.unmount();
    }
    // A session whose row is not read yet has no lane to name.
    act(() => useFleetStore.setState({ sessions: [], usage: [USAGE] }));
    const r = render(<LaneSection />);
    expect(r.container.innerHTML).toBe('');
    r.unmount();
  });

  it('the routing section is one line that says what runs', () => {
    stubWidth(1920);
    goTo(`/s/${ID}`);
    const routed = (live: string, fields: NonNullable<FleetSession['route']>['fields']): FleetSession => ({
      ...ROW, model: live, route: { fields, degraded: null, inert: [], unreadable: [] },
    });
    const line = (): HTMLElement => {
      const { container } = render(<RoutingSection />);
      const el = container.querySelector<HTMLElement>('.insp-routing-row');
      expect(el).not.toBeNull();
      return el!;
    };

    let el = line();
    expect(el.textContent).toBe('Runs model-x on Lane A · effort high');
    expect(el.querySelector("[data-command='session-model']")).not.toBeNull();
    expect(el.querySelector("[data-command='session-effort']")).not.toBeNull();
    cleanup();

    // A class asked for, and the roster entry carries no provider: not measurable, so nothing is asked or queued.
    act(() => useFleetStore.setState({ sessions: [routed('Sonnet 5', { class: 'opus' })] }));
    el = line();
    expect(el.textContent).not.toMatch(/asked|queued/);
    cleanup();

    // The same ask on a lane known to be Anthropic's: asked, in the header's pending style.
    act(() => useFleetStore.setState({
      roster: [{ id: 'lane-a', label: 'Lane A', hue: 'acct-1', homeAble: true, provider: 'anthropic' } as never],
    }));
    el = line();
    expect(el.textContent).toMatch(/ · asked Opus class$/);
    // The pill holds the asked words only: the separator is plain text beside it, so the pill never wraps it.
    expect(el.querySelector('.route-queued')?.textContent).toBe('asked Opus class');
  });

  it('the routing section passes the roster row on: a managed Codex lane asks its class by its own list (D-8686)', () => {
    stubWidth(1920);
    goTo(`/s/${ID}`);
    // `lane-b` is a neutral second Codex lane; the lane's read is seeded where `useLaneModels` finds it at once.
    put(laneModelsKey('lane-b'), {
      ok: true, lane: 'lane-b',
      models: { kind: 'read', classes: {
        fable: { model: 'model-6-delta', label: 'Delta 6', efforts: null },
        opus: { model: 'model-6.1-gamma', label: 'Gamma 6.1', efforts: null },
        sonnet: { model: 'model-6.1-alpha', label: 'Alpha 6.1', efforts: null },
        haiku: { model: 'model-6-beta', label: 'Beta 6', efforts: null },
      } },
    }, Date.now());
    const row: FleetSession = {
      ...ROW, wrapper: 'lane-b', model: 'model-6-beta',
      route: { fields: { class: 'opus' }, degraded: null, inert: [], unreadable: [] },
    };
    act(() => useFleetStore.setState({
      sessions: [row],
      roster: [{
        id: 'lane-b', label: 'Lane B', hue: 'acct-1', homeAble: true, provider: 'openai', kind: 'codex', managed: true,
        telemetry: 'codex',
      } as never],
    }));
    const { container } = render(<RoutingSection />);
    expect(container.querySelector('.route-queued')?.textContent).toBe('asked Gamma 6.1');
  });

  it('the routing line reads exactly the sentence, whichever parts it carries', () => {
    stubWidth(1920);
    goTo(`/s/${ID}`);
    act(() => useFleetStore.setState({
      roster: [{ id: 'lane-a', label: 'Lane A', hue: 'acct-1', homeAble: true, provider: 'anthropic' } as never],
    }));
    const route = (over: Partial<NonNullable<FleetSession['route']>>): FleetSession['route'] =>
      ({ fields: {}, degraded: null, inert: [], unreadable: [], ...over });
    const cases: [string, Partial<FleetSession>, string][] = [
      ['an asked class', { model: 'Sonnet 5', route: route({ fields: { class: 'opus' } }) }, ' · asked Opus class'],
      ['an asked effort', { route: route({ fields: { effort: 'max' } }) }, ' · asked effort max'],
      ['an inert class', { route: route({ fields: { class: 'opus' }, inert: ['class'] }) }, ' · model set by the lane'],
      ['an unreadable field', { route: route({ unreadable: ['effort'] }) }, ' · routing could not be read'],
      ['no model yet', { model: null }, 'Runs a model not read yet on Lane A'],
      ['no effort yet', { effort: null }, ' · set effort'],
      ['ultracode', { effort: 'xhigh', ultracode: true }, ' · effort ultracode'],
      ['an inert effort', { route: route({ fields: { effort: 'max' }, inert: ['effort'] }) }, ' · effort set by the lane'],
    ];
    for (const [name, over, expected] of cases) {
      const row: FleetSession = { ...ROW, ...over };
      act(() => useFleetStore.setState({ sessions: [row] }));
      const { container, unmount } = render(<RoutingSection />);
      const el = container.querySelector<HTMLElement>('.insp-routing-row')!;
      const sentence = routingLine(row, routeView(row, row.wrapper, undefined, 'anthropic', null), 'Lane A', null).sentence;
      // The shape really carries its part, and the component prints the sentence and nothing else.
      expect(sentence, name).toContain(expected);
      expect(el.textContent, name).toBe(sentence);
      // The separator travels with what follows it, so a narrow rail never ends a line on a lone "·": the effort door,
      // each ask and each note sit in a tail that opens on " · ", and no "·" stands outside a tail.
      const pieces = el.querySelectorAll("[data-command='session-effort'], .route-queued, .insp-note");
      expect(pieces.length, name).toBeGreaterThan(0);
      for (const piece of pieces) {
        const tail = piece.parentElement;
        expect(tail?.classList.contains('insp-routing-tail'), `${name}: ${piece.textContent}`).toBe(true);
        expect(tail?.textContent?.startsWith(' · '), `${name}: ${tail?.textContent}`).toBe(true);
      }
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let t = walker.nextNode(); t !== null; t = walker.nextNode()) {
        if (!t.textContent?.includes('·')) continue;
        expect(t.parentElement?.classList.contains('insp-routing-tail'), `${name}: lone '${t.textContent}'`).toBe(true);
      }
      // Two tails in a row would hold no break between them, so each tail opens on a break opportunity.
      for (const tail of el.querySelectorAll('.insp-routing-tail')) {
        expect(tail.previousSibling?.nodeName, `${name}: ${tail.textContent}`).toBe('WBR');
      }
      unmount();
    }

    // An inert effort on an ultracode pane draws a plain door, not the accent one around 'set by the lane'.
    const inertUltra: FleetSession = {
      ...ROW, effort: 'xhigh', ultracode: true, route: route({ fields: { effort: 'max' }, inert: ['effort'] }),
    };
    act(() => useFleetStore.setState({ sessions: [inertUltra] }));
    const r = render(<RoutingSection />);
    const door = r.container.querySelector<HTMLElement>("[data-command='session-effort']")!;
    expect(door.textContent).toBe('set by the lane');
    expect(door.className).not.toContain('ultra');
    r.unmount();
  });

  // The markup keeps each "·" with what follows; the stylesheet is what makes that tail unbreakable.
  it('a routing tail never breaks inside itself: its rule is nowrap', () => {
    const css = readFileSync(path.join(SRC, 'inspector/inspector.css'), 'utf8');
    expect(css).toMatch(/\.insp-routing-tail\s*\{[^}]*white-space:\s*nowrap;/);
  });

  it("the effort door's word before the pane reports one is the header chip's, written once", () => {
    const literal = /['"]set effort['"]/g;
    const code = (file: string) => readFileSync(path.join(SRC, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const header = code('session/sessionHeaderView.ts');
    const line = code('session/routingLine.ts');
    expect(header.match(literal), 'the header spells it').toHaveLength(1);
    expect(line.match(literal), 'the routing line takes it from the header').toBeNull();
  });
});

// Refined's inspector rail is gone (session overview card, wave F): the overview card holds its sections in the session
// pane at every desk width, so the rail's own cases (its width gate, its source scan, its markup against the shared
// sections) went with it. The card's order is `overview-sections.test.tsx`'s, its placement `overview-card.test.tsx`'s.
describe('the strips beside the overview card', () => {
  // Session overview card, wave B (B3): the overview card in the session pane holds the strips at every desk width, in
  // both skins, open or not; on a phone they stay in the chat. The card's own suite (`overview-card.test.tsx`) places it.
  it('at a desk the task and mail strips are not in the column, in either skin; below 900 they are (one instance per width)', () => {
    const store = createSessionStore(ID, {
      makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close() {} }) as unknown as WebSocket,
      api: { prompt: async () => {} },
    });
    act(() => {
      store.getState().apply({ type: 'backlog', uuid: 'u1', events: [], offset: 0, file: '/t.jsonl', missing: false });
    });
    const strips = (width: number, set = REFINED_SET): { task: boolean; mail: boolean } => {
      stubWidth(width);
      // The screen's unmount disconnects, and a teardown clears the mail: every render starts from a fresh frame.
      act(() => {
        store.getState().apply({ type: 'tasks', tasks: PLAN });
        store.getState().apply({ type: 'mail', mail: MAIL });
      });
      const r = render(
        <SkinSetProvider set={set}>
          <SessionScreen id={ID} store={store} />
        </SkinSetProvider>,
      );
      const column = r.container.querySelector('.chat-strips')!;
      const out = { task: column.querySelector('.task-strip') !== null, mail: column.querySelector('.mail-strip') !== null };
      r.unmount();
      return out;
    };
    expect(strips(1600)).toEqual({ task: false, mail: false });
    expect(strips(1920)).toEqual({ task: false, mail: false });
    expect(strips(1599)).toEqual({ task: false, mail: false });
    expect(strips(900)).toEqual({ task: false, mail: false });
    expect(strips(899)).toEqual({ task: true, mail: true });
    expect(strips(390)).toEqual({ task: true, mail: true });
    // No set has an inspector part (wave F; the frame's half is `instrument-shell.test.tsx`'s), and Instrument's card holds
    // the strips the same way: the card is the session screen's.
    expect(Object.keys(INSTRUMENT_SET)).not.toContain('Inspector');
    expect(strips(1920, INSTRUMENT_SET)).toEqual({ task: false, mail: false });
    expect(strips(390, INSTRUMENT_SET)).toEqual({ task: true, mail: true });
  });
});

// Session overview card, plan wave A, task A1 (the coordinator's ruling of 2026-11-30: the count and the fold are the
// card's, opt-in by `fold`; a section given no `fold` draws as the rail drew it, which wave F deleted).
//   a count not in the heading, or not heard with it ....................... "…its count in the heading a reader hears"
//   the fold sliced by a literal, or its door not wired to the list ......... "…draws OVERVIEW_ROWS, then See all…"
//   a Mail row cut, or a row's full text not in its title (wave 221) ........ "Mail hands the strip every delivery…"
//   Helpers' finished rows sliced, or counted out ........................... "…Helpers slices its running rows only"
//   the fold or the count reaching the rail ................................. "…the rail's section at the same rows"
describe("the overview card's sections: a count and a fold past OVERVIEW_ROWS (A1)", () => {
  const SEVEN: TaskItem[] = Array.from({ length: 7 }, (_, i) => task(String(i + 1), `step ${i}`, 'pending'));
  const SEVEN_MAIL: MailSummary[] = Array.from({ length: 7 }, (_, i) => ({
    ...MAIL[0]!, id: 100 + i, deliveryId: 100 + i, at: Date.now() - 1_000 * i, subject: `note ${i}`,
  }));
  const helper = (id: string, state: 'running' | 'done') => ({
    id, description: `Measure ${id}`, agentType: 'general-purpose', model: 'Sonnet', effort: 'high', state,
    startedAt: Date.now() - 60_000, endedAt: state === 'done' ? Date.now() - 1_000 : null, lastActivityAt: Date.now() - 1_000,
    tokens: null, summary: null, hasReport: false,
  });
  const subjects = (c: HTMLElement): string[] => [...c.querySelectorAll('.insp-task-subject')].map((e) => e.textContent ?? '');

  beforeEach(() => {
    stubWidth(1920);
    goTo(`/s/${ID}`);
  });

  it('a section carries its count in the heading a reader hears: Tasks with none running, the done count over the total', () => {
    act(() => getSessionStore(ID).getState().apply({ type: 'tasks', tasks: SEVEN }));
    render(<TasksSection fold />);
    expect(screen.getByRole('heading', { level: 2, name: 'Tasks 0 / 7' })).toBeInTheDocument();
  });

  // TASKS FOLLOW THE WORK (wave 231, spec §2.8). RED FIRST, and what each case catches:
  //   the card's first four rows kept (the old cut) ............................ "…50 tasks, task 25 running…"
  //   the window read in the status order, so nothing stands before the running one … "…50 tasks, task 25 running…"
  //   a gap row missing, or not read with its count ............................... "…50 tasks, task 25 running…"
  //   the pill still the total ..................................................... "…the pill reads its place"
  //   See all not opening every task, or opening them in another order ............ "…See all opens all fifty…"
  const FIFTY: TaskItem[] = Array.from({ length: 50 }, (_, i) => task(
    String(i + 1), `step ${i + 1}`, i < 24 ? 'completed' : i === 24 ? 'in_progress' : 'pending',
  ));
  /** The rows as drawn: a task by its subject, a gap row as `…`. */
  const rows = (c: HTMLElement): string[] => [...c.querySelectorAll('.insp-tasks > li')].map((li) => (
    li.classList.contains('insp-task-gap') ? (li.querySelector('[aria-hidden="true"]')?.textContent ?? '?') : li.querySelector('.insp-task-subject')?.textContent ?? '?'
  ));

  it('50 tasks, task 25 running: 22 to 27, in the list\'s number order, with a gap row each side, each read with its count', () => {
    // Handed in the status order the strip draws, so a window read in that order would put the running task first.
    act(() => getSessionStore(ID).getState().apply({ type: 'tasks', tasks: [...FIFTY].reverse() }));
    const { container } = render(<TasksSection fold />);
    expect(rows(container)).toEqual(['…', 'step 22', 'step 23', 'step 24', 'step 25', 'step 26', 'step 27', '…']);
    const gaps = [...container.querySelectorAll<HTMLElement>('.insp-task-gap')];
    expect(gaps.map((g) => g.querySelector('.sr-only')?.textContent)).toEqual(['21 more tasks', '23 more tasks']);
    expect(gaps.map((g) => g.title)).toEqual(['21 more tasks', '23 more tasks']);
    expect(container.querySelector('.insp-task[data-status="in_progress"] .insp-task-subject')?.textContent).toBe('step 25');
  });

  it('the pill reads its place: "25 / 50" while task 25 runs', () => {
    act(() => getSessionStore(ID).getState().apply({ type: 'tasks', tasks: FIFTY }));
    render(<TasksSection fold />);
    expect(screen.getByRole('heading', { level: 2, name: 'Tasks 25 / 50' })).toBeInTheDocument();
  });

  it('See all opens all fifty, in the number order, with no gap row, and Show fewer folds back to the window', () => {
    act(() => getSessionStore(ID).getState().apply({ type: 'tasks', tasks: FIFTY }));
    const { container } = render(<TasksSection fold />);
    const more = screen.getByRole('button', { name: SEE_ALL_LABEL });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    const list = container.querySelector('.insp-tasks')!;
    expect(list.id).not.toBe('');
    expect(more).toHaveAttribute('aria-controls', list.id);
    fireEvent.click(more);
    expect(rows(container)).toEqual(FIFTY.map((t) => t.subject));
    const fewer = screen.getByRole('button', { name: FEWER_LABEL });
    expect(fewer).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(fewer);
    expect(subjects(container)).toHaveLength(6);
  });

  it('six or fewer: the card draws every row, no gap and no fold', () => {
    act(() => getSessionStore(ID).getState().apply({ type: 'tasks', tasks: SEVEN.slice(0, 6) }));
    const { container } = render(<TasksSection fold />);
    expect(subjects(container)).toHaveLength(6);
    expect(container.querySelector('.insp-more')).toBeNull();
    expect(container.querySelector('.insp-task-gap')).toBeNull();
  });

  // Wave B, B0 (review 4450 F1, the coordinator's ruling), kept in wave H as the departure `card-mail-unsliced`: the
  // section hands the strip EVERY delivery and cuts no row, so no status mark is read over a slice. In the card the
  // heading is the one fold over mail, so the strip draws every row open with no head of its own (`rowsOnly`), each row
  // titled with its one line, and a parked delivery past the fourth says so on its own row.
  it('Mail hands the strip every delivery and cuts no row: every row drawn, each titled, a parked one past the fourth marked', () => {
    const EIGHT: MailSummary[] = Array.from({ length: 8 }, (_, i) => ({
      ...MAIL[0]!, id: 200 + i, deliveryId: 200 + i, at: Date.now() - 1_000 * i, subject: `note ${i}`,
      ...(i === 6 ? { state: 'queued', parkedAt: Date.now() - 60_000 } : {}),
    }) as MailSummary);
    act(() => getSessionStore(ID).getState().apply({ type: 'mail', mail: EIGHT }));
    setSectionFolded('mail', false);
    const { container } = render(<MailSection fold />);
    expect(screen.getByRole('heading', { level: 2, name: 'Mail 8 parked' })).toBeInTheDocument();
    // Every row drawn, open: no head, no fold of the strip's own, no See all.
    const rows = [...container.querySelectorAll('.mail-strip-row')];
    expect(rows).toHaveLength(8);
    expect(container.querySelector('.mail-strip-head')).toBeNull();
    expect(container.querySelector('.insp-more')).toBeNull();
    // Each row carries its one line as its title, and its text in the DOM.
    expect(rows[0]).toHaveAttribute('title', 'coordinator · question · note 0');
    expect(rows[0]!.querySelector('.mail-strip-subject')?.textContent).toBe('note 0');
    // The parked delivery is the seventh, past OVERVIEW_ROWS, and its own row says so.
    expect(OVERVIEW_ROWS).toBeLessThan(7);
    expect(rows[6]!.querySelector('.mail-strip-parked')).not.toBeNull();
  });

  // Review 4681 F1, the coordinator's ruling on wave 221: Mail starts folded and a folded section draws its heading line
  // only, so a parked, blocked or held delivery would be invisible there. The heading draws the strip's own marks over
  // every delivery (`MailMarks`, the one renderer the chat strip's head draws too) beside the count, folded and open
  // alike, and the heading's accessible name carries them.
  const markedMail = (over: Partial<MailSummary>): MailSummary[] => [
    { ...MAIL[0]!, id: 300, deliveryId: 300 },
    { ...MAIL[0]!, id: 301, deliveryId: 301, subject: 'the marked one', ...over },
  ];
  it.each([
    ['parked', { state: 'queued', attempts: 7, lastError: 'draft-present', parkedAt: Date.now() - 60_000 }, 'parked'],
    ['blocked', { state: 'queued', attempts: 3, lastError: 'draft-present' }, 'blocked'],
    ['held', {
      state: 'delivered', lastGate: 'not-idle', gateCount: MAIL_GATE_HELD_COUNT,
      gateSince: Date.now() - MAIL_GATE_HELD_MS - 60_000, gateAt: Date.now() - 1_000,
    }, 'held 1'],
  ] as const)('with Mail folded by default, a %s delivery shows its mark in the heading, folded and open', (_, over, mark) => {
    act(() => getSessionStore(ID).getState().apply({ type: 'mail', mail: markedMail(over as Partial<MailSummary>) }));
    const { container } = render(<MailSection fold />);
    const fold = screen.getByRole('button', { name: `Mail 2 ${mark}` });
    expect(fold, 'folded by default').toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('.mail-strip-row'), 'folded: no row drawn').toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: `Mail 2 ${mark}` })).toBeInTheDocument();
    fireEvent.click(fold);
    expect(screen.getByRole('button', { name: `Mail 2 ${mark}` })).toHaveAttribute('aria-expanded', 'true');
  });

  it('with nothing to mark, the Mail heading is its name and count only', () => {
    act(() => getSessionStore(ID).getState().apply({ type: 'mail', mail: markedMail({}) }));
    render(<MailSection fold />);
    expect(screen.getByRole('button', { name: 'Mail 2' })).toHaveAttribute('aria-expanded', 'false');
  });

  // Review 4694 F4: the heading's marks and the rows under it read ONE clock. The heading mounts folded and the rows only
  // when Mail opens, so two clocks would start at two times; near the held threshold the heading could say "held 1" over
  // rows that say no such thing, or the other way round.
  it('the heading\'s marks and the open rows read one clock, near the held threshold', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      const T0 = Date.UTC(2026, 11, 2, 12, 0, 0);
      vi.setSystemTime(T0);
      act(() => getSessionStore(ID).getState().apply({ type: 'mail', mail: markedMail({
        state: 'delivered', lastGate: 'not-idle', gateCount: MAIL_GATE_HELD_COUNT,
        gateSince: T0 - MAIL_GATE_HELD_MS + 10_000, gateAt: T0,
      }) }));
      // Mail folded: the heading's marks are drawn now, the rows are not; nothing is held yet.
      const { container } = render(<MailSection fold />);
      expect(screen.getByRole('button', { name: 'Mail 2' })).toHaveAttribute('aria-expanded', 'false');
      // Twenty seconds on (past the threshold, before the next 30 s tick) the operator opens Mail.
      vi.setSystemTime(T0 + 20_000);
      fireEvent.click(screen.getByRole('button', { name: /^Mail 2/ }));
      const fold = screen.getByRole('button', { name: /^Mail 2/ });
      expect(fold).toHaveAttribute('aria-expanded', 'true');
      const heldInHeading = (fold.textContent ?? '').includes('held');
      const heldInRows = container.querySelector('.mail-strip-row .mail-strip-held') !== null;
      expect(heldInRows, 'the rows say what the heading says').toBe(heldInHeading);
      // At the next tick (the fake clock keeps a timer's remaining 30 s across the system time set above) both say held.
      act(() => { vi.advanceTimersByTime(30_000); });
      expect(screen.getByRole('button', { name: 'Mail 2 held 1' })).toHaveAttribute('aria-expanded', 'true');
      expect(container.querySelector('.mail-strip-row .mail-strip-held')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  // The same ruling, counted: the card's Mail section, folded and open, runs ONE clock, its own; the heading's marks and the
  // strip's rows each start none of their own, so neither can drift from the other.
  it('the card\'s Mail section starts one timer, folded and open', () => {
    act(() => getSessionStore(ID).getState().apply({ type: 'mail', mail: markedMail({}) }));
    const real = window.setInterval;
    let started = 0;
    window.setInterval = ((...args: Parameters<typeof window.setInterval>) => { started += 1; return real(...args); }) as typeof window.setInterval;
    try {
      render(<MailSection fold />);
      expect(started, 'folded').toBe(1);
      fireEvent.click(screen.getByRole('button', { name: /^Mail 2/ }));
      expect(screen.getByRole('button', { name: /^Mail 2/ })).toHaveAttribute('aria-expanded', 'true');
      expect(started, 'open: the rows start none').toBe(1);
    } finally {
      window.setInterval = real;
    }
  });

  // Wave 223 (review 4699 T2, the mirror): the rail's section (no fold) hands the strip no clock, so the strip runs its own,
  // one timer. A section that handed its clock always (`now={now}` whatever `fold` is) would freeze the rail's strip, its own
  // clock idle and the section's never started: no timer at all, red here.
  it('the rail\'s Mail section (no fold) leaves the strip its own clock: one timer', () => {
    act(() => getSessionStore(ID).getState().apply({ type: 'mail', mail: markedMail({}) }));
    const real = window.setInterval;
    let started = 0;
    window.setInterval = ((...args: Parameters<typeof window.setInterval>) => { started += 1; return real(...args); }) as typeof window.setInterval;
    try {
      render(<MailSection />);
      expect(started, 'the strip\'s own').toBe(1);
    } finally {
      window.setInterval = real;
    }
  });

  // Wave 223 (review 4699 L3-3): the section's clock is idle while there is no mail, so its last tick can be old when mail
  // arrives. The first render that draws the mail reads the current time, not that tick: a delivery held as of now is
  // marked held on the commit that first draws it, never one commit later when the clock's effect catches up.
  it('the first commit after mail arrives reads the current clock, not the idle clock\'s last tick', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      const T0 = Date.UTC(2026, 11, 2, 12, 0, 0);
      vi.setSystemTime(T0);
      act(() => getSessionStore(ID).getState().apply({ type: 'mail', mail: [] }));
      const commits: (string | null)[] = [];
      const onRender = (): void => {
        commits.push(document.body.querySelector('.mail-strip-held-mark')?.textContent ?? null);
      };
      render(<Profiler id="mail" onRender={onRender}><MailSection fold /></Profiler>);
      // Twenty minutes with no mail: the section's clock is idle, so no tick moves it.
      const T1 = T0 + 20 * 60_000;
      vi.setSystemTime(T1);
      commits.length = 0;
      act(() => getSessionStore(ID).getState().apply({ type: 'mail', mail: markedMail({
        state: 'delivered', lastGate: 'not-idle', gateCount: MAIL_GATE_HELD_COUNT,
        gateSince: T1 - MAIL_GATE_HELD_MS - 60_000, gateAt: T1 - 1_000,
      }) }));
      expect(commits.length, 'the mail was drawn').toBeGreaterThan(0);
      expect(commits[0], 'held on the first commit that draws it').toBe('held 1');
      expect(screen.getByRole('button', { name: 'Mail 2 held 1' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('Tasks rows are one line in the card: the description visually hidden but read, both in the row\'s title', () => {
    act(() => getSessionStore(ID).getState().apply({ type: 'tasks', tasks: PLAN }));
    const { container, unmount } = render(<TasksSection fold />);
    const row = container.querySelector<HTMLElement>('.insp-task[data-status="completed"]')!;
    expect(row).toHaveAttribute('title', 'write the spec · why write the spec');
    const detail = row.querySelector('.insp-task-detail')!;
    expect(detail.textContent).toBe('why write the spec');
    expect(detail.classList.contains('sr-only')).toBe(true);
    unmount();
    // Without `fold` (the suites' section) every row is as it was: the description shown, no title.
    const open = render(<TasksSection />).container;
    const plain = open.querySelector<HTMLElement>('.insp-task[data-status="completed"]')!;
    expect(plain.hasAttribute('title')).toBe(false);
    expect(plain.querySelector('.insp-task-detail')!.classList.contains('sr-only')).toBe(false);
  });

  it('a list of seven shows six and See all, which opens seven and Show fewer', () => {
    act(() => getSessionStore(ID).getState().apply({ type: 'tasks', tasks: SEVEN }));
    const { container } = render(<TasksSection fold />);
    expect(subjects(container)).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: 'See all' }));
    expect(subjects(container)).toHaveLength(7);
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(subjects(container)).toHaveLength(6);
  });

  it('Helpers rows are one line in the card: line 2 visually hidden but read, the whole row in its title', () => {
    act(() => getSessionStore(ID).getState().apply({
      type: 'workflows', workflows: [], agents: [helper('run-0', 'running')],
    } as never));
    setSectionFolded('helpers', false);
    const { container } = render(<HelpersSection fold />);
    const row = container.querySelector<HTMLElement>('.helper-row')!;
    const line2 = row.querySelector('.helper-line2')!;
    expect(line2.classList.contains('sr-only')).toBe(true);
    expect(line2.textContent).toContain('subagent · general-purpose');
    expect(row.getAttribute('title')).toMatch(/^Measure run-0 · subagent · general-purpose · Sonnet · high/);
  });

  it('Helpers counts every row and slices its running rows only', () => {
    const running = Array.from({ length: 7 }, (_, i) => helper(`run-${i}`, 'running'));
    act(() => getSessionStore(ID).getState().apply({
      type: 'workflows', workflows: [], agents: [...running, helper('finished-0', 'done')],
    } as never));
    setSectionFolded('helpers', false);
    const { container } = render(<HelpersSection fold />);
    expect(screen.getByRole('heading', { level: 2, name: 'Helpers 8' })).toBeInTheDocument();
    const mainRows = (): number => container.querySelectorAll('.helpers-main > li').length;
    expect(mainRows()).toBe(OVERVIEW_ROWS);
    // The finished fold is the panel's own, and stays.
    expect(container.querySelector('.helpers-fold')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: SEE_ALL_LABEL }));
    expect(mainRows()).toBe(7);
  });

  // Wave B, B0 (review 4450 F4): helpersWords' own rule says a "not known" note shows only while a row it concerns is
  // drawn, so while the card folds the running rows the notes count the drawn rows alone; the running count stays whole.
  it('Helpers\' "not known" notes count only the rows drawn while folded; the running count stays whole', () => {
    const flow = (id: string) => ({
      id, name: `flow-${id}`, state: 'running', done: 1, failed: 0, total: 4, phase: 'Build', phases: ['Build'],
      startedAt: Date.now() - 60_000, endedAt: null, tokens: null, tokensUnmeasured: 0, agents: [], agentsOmitted: 0,
      lastActivityAt: Date.now() - 1_000,
    });
    act(() => getSessionStore(ID).getState().apply({
      type: 'workflows', workflows: Array.from({ length: 7 }, (_, i) => flow(`w${i}`)), agents: [],
    } as never));
    setSectionFolded('helpers', false);
    const { container } = render(<HelpersSection fold />);
    const head = (): string => container.querySelector('.helpers-panel-head')?.textContent ?? '';
    expect(head()).toContain('7 running');
    expect(head()).toContain(`tokens not known for ${OVERVIEW_ROWS} workflows`);
    fireEvent.click(screen.getByRole('button', { name: SEE_ALL_LABEL }));
    expect(head()).toContain('7 running');
    expect(head()).toContain('tokens not known for 7 workflows');
  });

  it("the rail's section at the same rows shows no count and no fold (the rail as on main)", () => {
    const running = Array.from({ length: 7 }, (_, i) => helper(`run-${i}`, 'running'));
    act(() => {
      const s = getSessionStore(ID).getState();
      s.apply({ type: 'tasks', tasks: SEVEN });
      s.apply({ type: 'mail', mail: SEVEN_MAIL });
      s.apply({ type: 'workflows', workflows: [], agents: running } as never);
    });
    const { container } = render(<><TasksSection /><MailSection /><HelpersSection /></>);
    for (const name of ['Tasks', 'Mail', 'Helpers']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    expect(container.querySelector('.insp-count')).toBeNull();
    expect(container.querySelector('.insp-more')).toBeNull();
    expect(subjects(container)).toHaveLength(7);
    expect(container.querySelector('.mail-strip-count')?.textContent).toBe('7');
    expect(container.querySelectorAll('.helpers-main > li')).toHaveLength(7);
  });
});
