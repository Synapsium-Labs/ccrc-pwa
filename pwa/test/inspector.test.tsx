// The inspector's shared sections and Refined's rail (W2 Task S8, D-5474; spec §5.1 and §5.3, Inspector).
//
// RED FIRST, and what each case catches:
//   the rail at `min-width: 1440px` ....................................... "…renders at 1600 and not at 1599…"
//   the column keeps the task strip at 1600 ............................... "…one instance per width"
//   a section re-implemented inside `InspectorRail.tsx` .................... "…are the shared components"
//   `useInspectorSession` reads the id from a prop the frame never passes .. "…nothing off a session route"
//   the section ignores `tasksTouchedAt` (D-5372 lost at >=1600) ............ "…a stale plan is a plan left open"
//   a section re-implemented as an arrow or an aliased import .............. "…the same markup as the shared ones"
//   the model and effort doors named by their value alone .................. "…named by their field"
//   the routing tail's nowrap rule removed from inspector.css ................ "…its rule is nowrap"
//   "set effort" typed again in routingLine.ts or the header (C12 item 1) ... "…the header chip's, written once"
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { TASKS_STALE_MS, type AccountUsage, type FleetSession, type MailSummary, type TaskItem } from '../../shared/api';
import {
  HelpersSection, HistorySection, InspectorSections, LaneSection, MailSection, PrSection, RoutingSection, TasksSection,
} from '../src/inspector/InspectorSections';
import { OVERVIEW_ROWS } from '../src/inspector/overviewWords';
import { navigate } from '../src/lib/router';
import { clearScreenCache, laneModelsKey, put } from '../src/lib/screenCache';
import { routeView } from '../src/session/routeView';
import { routingLine } from '../src/session/routingLine';
import { SessionScreen } from '../src/screens/SessionScreen';
import { SkinSetProvider } from '../src/skins/frame';
import { INSTRUMENT_SET } from '../src/skins/instrument/parts';
import { InspectorRail } from '../src/skins/refined/InspectorRail';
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
      const rail = render(<Rail />);
      expect(rail.container.innerHTML, p).toBe('');
      rail.unmount();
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
    for (const row of [workspaceNoPr, workspaceNullPr, mainCheckout]) {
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

  it('History renders alone when nothing else has content', () => {
    stubWidth(1920);
    goTo(`/s/${BARE}`);
    // No fleet row yet (a deep link), no tasks, no mail, no usage reading.
    act(() => useFleetStore.setState({ sessions: [], usage: null }));
    let r = render(<Rail />);
    expect(sectionIds(r.container)).toEqual(['history']);
    r.unmount();

    // A main checkout with a row: what runs is content, so Routing joins History and nothing else does.
    act(() => useFleetStore.setState({
      sessions: [fleetSession({ id: BARE, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', model: 'model-x', effort: 'high' })],
      usage: [],
    }));
    r = render(<Rail />);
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

/** The rail itself. Refined's set places it no more (session overview card, wave B: the overview card holds its sections
 *  in the session pane), but the file stands until wave F retires it, so its cases render it directly. */
function Rail(): ReactNode {
  expect(REFINED_SET.Inspector, "Refined's set places no inspector from wave B").toBeNull();
  return <InspectorRail />;
}

describe("Refined's inspector rail", () => {
  it("Refined's rail renders at 1600 and not at 1599, only on a session route", () => {
    goTo(`/s/${ID}`);
    stubWidth(1600);
    let r = render(<Rail />);
    expect(r.container.querySelector('.ref-inspector')).not.toBeNull();
    expect(r.container.querySelectorAll('[data-section]').length).toBe(6);
    r.unmount();

    stubWidth(1599);
    r = render(<Rail />);
    expect(r.container.innerHTML).toBe('');
    r.unmount();

    stubWidth(1920);
    goTo('/');
    r = render(<Rail />);
    expect(r.container.innerHTML).toBe('');
    r.unmount();

    // The stylesheet gives the rail its 320 track at the same width, and an empty aside no cell.
    const css = readFileSync(path.join(SRC, 'skins/refined/refined.css'), 'utf8');
    expect(css).toMatch(/@media \(min-width: 1600px\)\s*\{[^@]*minmax\(0, 1fr\) 320px/);
    expect(css).toMatch(/\.ref-frame > \.shell-inspector:empty\s*\{\s*display: none;/);
  });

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
    // Instrument places no inspector, and its card holds the strips the same way: the card is the session screen's.
    expect(INSTRUMENT_SET.Inspector).toBeNull();
    expect(strips(1920, INSTRUMENT_SET)).toEqual({ task: false, mail: false });
    expect(strips(390, INSTRUMENT_SET)).toEqual({ task: true, mail: true });
  });

  it("the rail's sections are the shared components", () => {
    const src = readFileSync(path.join(SRC, 'skins/refined/InspectorRail.tsx'), 'utf8');
    const code = src.replace(/^\s*\/\/.*$/gm, '');
    for (const name of ['TasksSection', 'MailSection', 'PrSection', 'RoutingSection', 'LaneSection', 'HistorySection']) {
      expect(code, name).toMatch(new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '\\.\\./\\.\\./inspector/`));
      expect(code, name).toContain(`<${name} />`);
    }
    // It defines one component, the rail, and reads no store itself: no arrow component, no aliased import.
    expect([...code.matchAll(/\bfunction\s+(\w+)/g)].map((m) => m[1])).toEqual(['InspectorRail']);
    expect(code).not.toMatch(/\bconst\s+[A-Z]\w*\s*=/);
    expect(code).not.toMatch(/import \{[^}]*\bas\b[^}]*\}/);
    expect(code).not.toMatch(/getSessionStore|useSyncExternalStore|useFleetStore|<section|<ol\b|<Meter|MailStrip|PrKeycap/);
  });

  it("the rail's sections render the same markup as the shared ones, in the spec's order", () => {
    stubWidth(1600);
    goTo(`/s/${ID}`);
    const rail = render(<Rail />);
    // React's generated ids differ between two renders; everything else must match.
    const markup = (e: Element): string => e.outerHTML.replace(/_r_\w+_/g, 'ID');
    const railSections = [...rail.container.querySelectorAll('[data-section]')].map(markup);
    rail.unmount();
    const shared = render(<InspectorSections />);
    const sharedSections = [...shared.container.querySelectorAll('[data-section]')].map(markup);
    shared.unmount();
    expect(railSections).toHaveLength(6);
    expect(railSections).toEqual(sharedSections);
  });
});

// Session overview card, plan wave A, task A1 (the coordinator's ruling of 2026-11-30: the count and the fold are the
// card's, opt-in by `fold`; the rail passes nothing and renders as on main until wave F retires it).
//   a count not in the heading, or not heard with it ....................... "…its count in the heading a reader hears"
//   the fold sliced by a literal, or its door not wired to the list ......... "…draws OVERVIEW_ROWS, then show N more"
//   MailStrip handed every delivery under a fold ............................ "…Mail is sliced the same way"
//   Helpers' finished rows sliced, or counted out ........................... "…Helpers slices its running rows only"
//   the fold or the count reaching the rail ................................. "…the rail's section at the same rows"
describe("the overview card's sections: a count and a fold past OVERVIEW_ROWS (A1)", () => {
  const SEVEN: TaskItem[] = Array.from({ length: 7 }, (_, i) => task(`t${i}`, `step ${i}`, 'pending'));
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

  it('a section carries its count in the heading a reader hears', () => {
    act(() => getSessionStore(ID).getState().apply({ type: 'tasks', tasks: SEVEN }));
    render(<TasksSection fold />);
    expect(screen.getByRole('heading', { level: 2, name: 'Tasks 7' })).toBeInTheDocument();
  });

  it('Tasks with more rows than OVERVIEW_ROWS draws OVERVIEW_ROWS, then show N more, which opens them all and folds back', () => {
    act(() => getSessionStore(ID).getState().apply({ type: 'tasks', tasks: SEVEN }));
    const { container } = render(<TasksSection fold />);
    expect(subjects(container)).toHaveLength(OVERVIEW_ROWS);
    const more = screen.getByRole('button', { name: `show ${7 - OVERVIEW_ROWS} more` });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    const list = container.querySelector('.insp-tasks')!;
    expect(list.id).not.toBe('');
    expect(more).toHaveAttribute('aria-controls', list.id);
    fireEvent.click(more);
    expect(subjects(container)).toHaveLength(7);
    const fewer = screen.getByRole('button', { name: 'show fewer' });
    expect(fewer).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(fewer);
    expect(subjects(container)).toHaveLength(OVERVIEW_ROWS);
  });

  it('at OVERVIEW_ROWS or fewer the card draws every row and no fold', () => {
    act(() => getSessionStore(ID).getState().apply({ type: 'tasks', tasks: SEVEN.slice(0, OVERVIEW_ROWS) }));
    const { container } = render(<TasksSection fold />);
    expect(subjects(container)).toHaveLength(OVERVIEW_ROWS);
    expect(container.querySelector('.insp-more')).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: `Tasks ${OVERVIEW_ROWS}` })).toBeInTheDocument();
  });

  // Wave B, B0 (review 4450 F1, the coordinator's ruling): the strip is its own fold, closed by default, and it says its
  // count, its newest headline and its parked, blocked and held marks over EVERY delivery. The section hands it the whole
  // list and folds nothing, so the heading's count is the strip's and a parked delivery past the fifth is still marked.
  it("Mail hands MailStrip every delivery and folds nothing: the strip's own fold, count and marks cover them all", () => {
    const EIGHT: MailSummary[] = Array.from({ length: 8 }, (_, i) => ({
      ...MAIL[0]!, id: 200 + i, deliveryId: 200 + i, at: Date.now() - 1_000 * i, subject: `note ${i}`,
      ...(i === 6 ? { state: 'queued', parkedAt: Date.now() - 60_000 } : {}),
    }) as MailSummary);
    act(() => getSessionStore(ID).getState().apply({ type: 'mail', mail: EIGHT }));
    const { container } = render(<MailSection fold />);
    expect(screen.getByRole('heading', { level: 2, name: 'Mail 8' })).toBeInTheDocument();
    // The strip is closed: no row is drawn, and its head counts all eight.
    expect(container.querySelector('.mail-strip-row')).toBeNull();
    expect(container.querySelector('.mail-strip-count')?.textContent).toBe('8');
    // The parked delivery is the seventh, past OVERVIEW_ROWS, and the closed strip still marks it.
    expect(OVERVIEW_ROWS).toBeLessThan(7);
    expect(container.querySelector('.mail-strip-parked-mark')).not.toBeNull();
    // The section offers no fold of its own over the strip's.
    expect(container.querySelector('.insp-more')).toBeNull();
  });

  it('Helpers counts every row and slices its running rows only', () => {
    const running = Array.from({ length: 7 }, (_, i) => helper(`run-${i}`, 'running'));
    act(() => getSessionStore(ID).getState().apply({
      type: 'workflows', workflows: [], agents: [...running, helper('finished-0', 'done')],
    } as never));
    const { container } = render(<HelpersSection fold />);
    expect(screen.getByRole('heading', { level: 2, name: 'Helpers 8' })).toBeInTheDocument();
    const mainRows = (): number => container.querySelectorAll('.helpers-main > li').length;
    expect(mainRows()).toBe(OVERVIEW_ROWS);
    // The finished fold is the panel's own, and stays.
    expect(container.querySelector('.helpers-fold')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: `show ${7 - OVERVIEW_ROWS} more` }));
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
    const { container } = render(<HelpersSection fold />);
    const head = (): string => container.querySelector('.helpers-panel-head')?.textContent ?? '';
    expect(head()).toContain('7 running');
    expect(head()).toContain(`tokens not known for ${OVERVIEW_ROWS} workflows`);
    fireEvent.click(screen.getByRole('button', { name: `show ${7 - OVERVIEW_ROWS} more` }));
    expect(head()).toContain('7 running');
    expect(head()).toContain('tokens not known for 7 workflows');
  });

  // Wave B, B0 (review 4450 F5): the rail itself, not the bare sections, so `<HelpersSection fold />` written into the rail
  // reds here. It stands until wave F retires the rail.
  it("the rail's own Helpers section has no count and no fold", () => {
    const running = Array.from({ length: 7 }, (_, i) => helper(`run-${i}`, 'running'));
    act(() => getSessionStore(ID).getState().apply({ type: 'workflows', workflows: [], agents: running } as never));
    const { container } = render(<InspectorRail />);
    const helpers = container.querySelector('[data-section="helpers"]')!;
    expect(helpers).not.toBeNull();
    expect(within(helpers as HTMLElement).getByRole('heading', { level: 2, name: 'Helpers' })).toBeInTheDocument();
    expect(helpers.querySelector('.insp-count')).toBeNull();
    expect(helpers.querySelector('.insp-more')).toBeNull();
    expect(helpers.querySelectorAll('.helpers-main > li')).toHaveLength(7);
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
