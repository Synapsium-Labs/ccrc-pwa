// The overview card's Overview, Session and Programme sections, and the card's body in the spec's order (session overview
// card, plan wave A, tasks A3 and A4; spec 2026-11-29 §2.3; the coordinator's ruling 5: no History section, History is a
// door of the Overview section).
//
// RED FIRST, and what each case catches:
//   a door list of its own, Terminal among the doors, or a door that runs nothing ... "…the menu's doors, each running its command"
//   the details door or the lifted glance in the card, a phone's details folded ...... "…every detail in full at a phone's width"
//   a chip kind the section forgets, or a section drawn over nothing ................. "…draws for each of its chips alone"
//   goal rows ahead of the coordination line ........................................ "…the coordination line before the goal rows"
//   a header fact the card's three sections lose ..................................... "…every header fact but the name and status"
//   the sections out of the spec's order, a History section, or an empty one drawn ... "…in the spec's order"
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import type { FleetSession, MailSummary, TaskItem } from '../../shared/api';
import { fleetSession } from './fleetFixture';
import { DOOR_EVENT } from '../src/command/door';
import { headerFacts, sessionFacts, type FactInput } from '../src/fleet/sessionFacts';
import type { ChildRunContext } from '../src/fleet/runWords';
import { OverviewDoorsSection } from '../src/inspector/OverviewDoorsSection';
import { OverviewSections } from '../src/inspector/OverviewSections';
import { ProgrammeSection } from '../src/inspector/ProgrammeSection';
import { SessionSection } from '../src/inspector/SessionSection';
import {
  OVERVIEW_ACT_IDS, OVERVIEW_DOOR_ICONS, OVERVIEW_DOOR_IDS, OVERVIEW_SWITCH_ID, SESSION_CHIP_KINDS, sessionSectionShows, type SessionChipKind,
} from '../src/inspector/overviewWords';
import { api } from '../src/lib/api';
import { navigate } from '../src/lib/router';
import { setSkin } from '../src/lib/skin';
import { sessionHeaderView, type HeaderChip, type SessionHeaderView } from '../src/session/sessionHeaderView';
import { useFleetStore } from '../src/stores/fleet';
import { getSessionStore } from '../src/stores/session';

const NOW = 1_800_000_000_000;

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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const row = (over: Partial<FleetSession> = {}): FleetSession => fleetSession({
  id: 'lane-a-project-a-ws-a', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workspace: 'ws-a', name: 'ws-a',
  role: 'child', status: 'idle', bucket: 'idle', branch: 'ws/ws-a', model: 'model-x', effort: 'high',
  statusUpdatedAt: NOW - 120_000, ...over,
});
const RUN = { id: 40, program: 'port-api', programTitle: 'Port the API', wave: 5, waveOf: 7, kind: 'work' as const };
const childRun = (coordinator: string | null = 'programme coordinator'): ChildRunContext => ({ run: RUN, coordinator });

/** The header's own view, as the session screen builds it, from the facts the fleet card reads. */
function viewOf(input: FactInput | null, over: { repo?: string | null; programme?: { slug: string; title: string } | null;
  session?: FleetSession | null; marks?: { model: string | null; effort: string | null }; queuedField?: 'class' | 'effort' | null;
} = {}): SessionHeaderView {
  const facts = input === null ? null : sessionFacts(input);
  const session = over.session !== undefined ? over.session : (input?.session ?? null);
  return sessionHeaderView({
    session, status: session?.status ?? null, statusUpdatedAt: null, facts, now: NOW, finePointer: true,
    repo: over.repo ?? null, programme: over.programme ?? null, queuedField: over.queuedField ?? null,
    ...(over.marks === undefined ? {} : { marks: over.marks }),
    fallback: { title: 'ws-a', crumb: 'project-a', wrapper: 'lane-a' },
  });
}

/** What a reader sees: the text with the screen-reader-only words taken out, spaces folded. */
const visible = (el: Element): string => {
  const c = el.cloneNode(true) as Element;
  for (const x of c.querySelectorAll('.sr-only')) x.remove();
  return (c.textContent ?? '').replace(/\s+/g, ' ');
};

describe('the Overview section (A3)', () => {
  // Wave 232 (spec §2.8): Docs and History, the Browser tools switch, then the closing acts (Move, and Archive here), each
  // running its command; Terminal never.
  it("draws the menu's doors, the Browser tools switch and the closing acts, each running its command; Terminal never", () => {
    const view = viewOf({ session: row(), now: NOW });
    expect(view.menu.some((e) => e.id === 'session-docs')).toBe(true);
    const { container } = render(<OverviewDoorsSection view={view} />);
    // Docs is a link (wave 232: what the menu's Docs item was), the rest buttons.
    const controls = [...container.querySelectorAll<HTMLElement>('[data-section="overview"] :is(button, a)')];
    expect(controls[0]!.tagName).toBe('A');
    const ids = [...OVERVIEW_DOOR_IDS, OVERVIEW_SWITCH_ID, 'session-swap', 'session-archive'];
    expect(controls.map((d) => d.dataset.command)).toEqual(ids);
    expect(controls.map((d) => d.getAttribute('aria-label') ?? d.textContent))
      .toEqual(['Docs', 'History', 'Browser tools', 'Move to another account', 'Archive']);
    expect(container.querySelector('[data-command="open-terminal"]')).toBeNull();
    const ran: string[] = [];
    const listen = (e: Event): void => { ran.push((e as CustomEvent<string>).detail); };
    window.addEventListener(DOOR_EVENT, listen);
    try {
      for (const d of controls) fireEvent.click(d);
    } finally {
      window.removeEventListener(DOOR_EVENT, listen);
    }
    expect(ran).toEqual(ids);
  });

  // Wave H (task H3, spec §2.7): the doors are a vertical list of rows, each an icon for its kind and its label. RED FIRST:
  // doors drawn side by side as underlined links, or a row with no icon, reds here. Wave 232: the switch's row and the
  // closing acts are rows of the same list, each with its icon.
  it('draws the rows as a list, each an icon and its label', () => {
    const { container } = render(<OverviewDoorsSection view={viewOf({ session: row(), now: NOW })} />);
    const list = container.querySelector('[data-section="overview"] ul.insp-doors')!;
    expect(list).not.toBeNull();
    const items = [...list.children];
    expect(items.map((li) => li.tagName)).toEqual(['LI', 'LI', 'LI', 'LI', 'LI']);
    for (const li of items) {
      const button = li.querySelector<HTMLElement>(':is(button, a)')!;
      if (button.getAttribute('role') === 'switch') {
        expect(li.querySelector('svg'), 'the switch row\'s icon').not.toBeNull();
        expect(li.querySelector('label.insp-row-label')?.textContent).toBe('Browser tools');
        continue;
      }
      expect(button.firstElementChild!.tagName.toLowerCase(), button.textContent!).toBe('svg');
      expect(button.querySelector('.insp-row-label')!.textContent, button.textContent!).toBe(button.textContent);
    }
    expect(Object.keys(OVERVIEW_DOOR_ICONS).sort()).toEqual([...OVERVIEW_DOOR_IDS, OVERVIEW_SWITCH_ID, ...OVERVIEW_ACT_IDS].sort());
  });

  it('draws Docs only when the menu offers it, and a row the menu offers disabled is disabled', () => {
    const view = viewOf({ session: row(), now: NOW });
    const noDocs: SessionHeaderView = { ...view, menu: view.menu.filter((e) => e.id !== 'session-docs') };
    const { container, unmount } = render(<OverviewDoorsSection view={noDocs} />);
    expect([...container.querySelectorAll('button')].map((d) => d.getAttribute('data-command')))
      .toEqual(['open-history', 'session-browser', 'session-swap', 'session-archive']);
    unmount();
    // Before the first frame the menu offers Browser tools disabled, and Archive (no row to archive).
    render(<OverviewDoorsSection view={viewOf(null, { session: null })} />);
    expect(screen.getByRole('switch', { name: 'Browser tools' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'History' })).toBeEnabled();
  });
});

describe('the Session section (A3)', () => {
  it("draws the header's fact chips and every detail in full at a phone's width: no details door, no lifted glance", () => {
    stubWidth(390);
    const session = row({ tasks: { done: 2, total: 5, running: 1, active: null }, held: 'waiting on the schema decision' });
    const view = viewOf({ session, now: NOW }, { repo: 'org-a/repo-a' });
    const { container } = render(<SessionSection view={view} />);
    const section = container.querySelector<HTMLElement>('[data-section="session"]')!;
    expect(section).not.toBeNull();
    const text = visible(section);
    expect(text).toContain('lane-a');
    expect(text).toContain('org-a/repo-a');
    expect(within(section).getByText('model-x').closest('button')).toHaveAttribute('data-command', 'session-model');
    expect(within(section).getByText('high').closest('button')).toHaveAttribute('data-command', 'session-effort');
    expect(text).toContain('ws/ws-a');
    // The details, in full, with no door to open them and no glance lifted above them.
    expect(section.querySelector('.chat-facts')).not.toBeNull();
    expect(text).toContain('held: waiting on the schema decision');
    expect(screen.queryByRole('button', { name: 'Session details' })).toBeNull();
    expect(section.querySelector('.chat-glance')).toBeNull();
    // The status stays in the header: the section draws no lamp and no status word.
    expect(section.querySelector('.status-line')).toBeNull();
  });

  it('draws for each of its chips alone, and nothing over a view with none of them', () => {
    const view = viewOf({ session: row(), now: NOW });
    // Wave B, B0 (review 4450 F3): typed over the header's chip kinds less those other sections hold (`SessionChipKind`),
    // not over the list under test, so a kind the header gains and the Session section forgets is a compile error here
    // (the type check is the red), and `SESSION_CHIP_KINDS` is derived from the same complete table.
    const samples: Record<SessionChipKind, HeaderChip> = {
      lane: { kind: 'lane', text: 'lane-a', title: undefined },
      restart: { kind: 'restart', text: 'restarted', title: 'restarted', cause: 'unknown' as never },
      repo: { kind: 'repo', text: 'org-a/repo-a' },
      archived: { kind: 'archived', text: 'archived', parts: ['archived'] },
      model: { kind: 'model', text: 'model-x', queued: false, mark: null },
      effort: { kind: 'effort', text: 'high', ultra: false, queued: false, mark: null },
      branch: { kind: 'branch', text: 'ws/ws-a' },
    };
    // The list is the table's, in the fact chips' order, and every sample kind is in it.
    expect([...SESSION_CHIP_KINDS]).toEqual(['lane', 'restart', 'repo', 'archived', 'model', 'effort', 'branch']);
    expect([...SESSION_CHIP_KINDS].sort()).toEqual(Object.keys(samples).sort());
    for (const kind of SESSION_CHIP_KINDS) {
      const alone: SessionHeaderView = { ...view, chips: [samples[kind]] };
      expect(sessionSectionShows(alone), kind).toBe(true);
      const { container, unmount } = render(<SessionSection view={alone} />);
      expect(container.querySelector('[data-section="session"]'), kind).not.toBeNull();
      unmount();
    }
    // A details row with a fact in it is enough on its own.
    const held = viewOf({ session: row({ held: 'waiting on the schema decision' }), now: NOW });
    const detailsAlone: SessionHeaderView = { ...held, chips: held.chips.filter((c) => c.kind === 'status' || c.kind === 'details') };
    expect(sessionSectionShows(detailsAlone)).toBe(true);
    // Wave D: the card draws the details itself (wave B's ruling B left them to the header until then), so a details row
    // alone draws the section, with the row in it.
    const detailsOnly = render(<SessionSection view={detailsAlone} />);
    expect(detailsOnly.container.querySelector('[data-section="session"] .chat-facts')).not.toBeNull();
    detailsOnly.unmount();
    const none: SessionHeaderView = { ...view, chips: view.chips.filter((c) => c.kind === 'status') };
    expect(sessionSectionShows(none)).toBe(false);
    const { container } = render(<SessionSection view={none} />);
    expect(container.innerHTML).toBe('');
  });

  // Wave 231 (spec §2.8): the Lane section is gone, and its meter is drawn here, under the lane chip, through the accounts'
  // own meter row. RED FIRST: no meter in Session, a copy of the row, or a meter drawn over no reading reds here.
  it("draws the lane's meter under the lane chip, through the accounts' meter row, and none without a reading", () => {
    const SID = 'lane-a-project-a-ws-a';
    act(() => navigate(`/s/${SID}`));
    act(() => useFleetStore.setState({
      sessions: [row()],
      usage: [{ wrapper: 'lane-a', five: 12, seven: 64, ts: null, fiveResetAt: null, sevenResetAt: null, fiveRolledOver: false,
        sevenRolledOver: false, disabled: false, authDead: false } as never],
      roster: [{ id: 'lane-a', label: 'Lane A', hue: 'acct-1', homeAble: true } as never],
    }));
    const view = viewOf({ session: row(), now: NOW });
    const { container, unmount } = render(<SessionSection view={view} />);
    const section = container.querySelector<HTMLElement>('[data-section="session"]')!;
    const meter = section.querySelector<HTMLElement>('.insp-lane-meter > .acct-row')!;
    expect(meter, 'the meter row').not.toBeNull();
    // The binding window, the fuller of the two: the week at 64%.
    expect(meter.querySelector('.acct-win')?.textContent).toBe('7d');
    expect(visible(meter)).toContain('64%');
    // Under the chips: the chips' row first, the meter after it, then the details.
    const chips = section.querySelector('.insp-session-chips')!;
    expect(chips, 'the chips row').not.toBeNull();
    expect(chips.compareDocumentPosition(meter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chips.querySelector('.chip')?.textContent).toContain('lane-a');
    unmount();
    act(() => useFleetStore.setState({ usage: null }));
    const bare = render(<SessionSection view={view} />);
    expect(bare.container.querySelector('.acct-row'), 'no reading, no meter').toBeNull();
    expect(bare.container.querySelector('[data-section="session"]'), 'the section still draws').not.toBeNull();
  });

  // Wave 231 (spec §2.8): the Routing section is gone; the words for a model or effort asked and not read back yet ride the
  // chips' own pending mark. RED FIRST: the mark saying "queued" over a known ask, or only one field marked, reds here.
  it("the routing record's words ride the model and effort chips' pending mark; the local write's mark still says queued", () => {
    const asked = viewOf({ session: row(), now: NOW }, { marks: { model: 'asked Opus class', effort: 'asked effort max' } });
    const { container, unmount } = render(<SessionSection view={asked} />);
    const model = container.querySelector<HTMLElement>("[data-command='session-model']")!;
    const effort = container.querySelector<HTMLElement>("[data-command='session-effort']")!;
    expect(model.querySelector('.route-queued')?.textContent).toBe('asked Opus class');
    expect(effort.querySelector('.route-queued')?.textContent).toBe('asked effort max');
    // Named by their field, as the Routing section's doors were, with the mark's words before "change".
    expect(model).toHaveAccessibleName('Model: model-x, asked Opus class, change');
    expect(effort).toHaveAccessibleName('Effort: high, asked effort max, change');
    unmount();
    const local = viewOf({ session: row(), now: NOW }, { queuedField: 'effort' });
    const plain = render(<SessionSection view={local} />);
    expect(plain.container.querySelector("[data-command='session-effort'] .route-queued")?.textContent).toBe('queued');
    expect(plain.container.querySelector("[data-command='session-model'] .route-queued")).toBeNull();
    expect(plain.container.querySelector("[data-command='session-model']")).toHaveAccessibleName('Model: model-x, change');
    plain.unmount();
    // The Routing section's two notes ride the same mark: a field the lane sets, a read that failed.
    const notes = viewOf({ session: row(), now: NOW }, { marks: { model: 'model set by the lane', effort: 'routing could not be read' } });
    const n = render(<SessionSection view={notes} />);
    expect(n.container.querySelector("[data-command='session-model'] .route-queued")?.textContent).toBe('model set by the lane');
    expect(n.container.querySelector("[data-command='session-effort'] .route-queued")?.textContent).toBe('routing could not be read');
  });
});

describe('the Programme section (A3)', () => {
  afterEach(() => vi.restoreAllMocks());

  const child = () => row({ child: { kind: 'child', runId: 40 }, held: 'program:port-api wave:5/7 run:40' });

  it('draws the coordination line before the goal rows', async () => {
    vi.spyOn(api, 'plan').mockResolvedValue({
      ok: true,
      plan: { program: 'port-api', planned: true, initiatives: [], epics: [], doneWhen: [] },
      work: {
        source: 'plan', end: null, verdicts: 'read',
        counts: { done: 1, 'in-progress': 0, 'waiting-on-you': 0, held: 0, 'not-started': 1, dropped: 0, closed: 0, 'left-open': 0, failed: 0 },
        items: [], phases: [], notInPhase: [], initiatives: [], doneWhen: [], beforePlan: null, runs: null,
        epics: [{ key: 'reader', title: 'Port the reader', done: 1, total: 2, url: null, dropped: false,
          checkpointsMet: 0, checkpointsTotal: 0, checkpoints: [], items: [] }],
      },
    });
    const view = viewOf({ session: child(), now: NOW, childRun: childRun() }, { programme: { slug: 'port-api', title: 'Port the API' } });
    const { container } = render(<ProgrammeSection view={view} />);
    const section = container.querySelector<HTMLElement>('[data-section="programme"]')!;
    const coord = section.querySelector('.chat-coord')!;
    expect(visible(coord)).toContain('port-api · wave 5 of 7');
    expect(visible(coord)).toContain('coordinated from programme coordinator');
    const planLine = await within(section).findByRole('list', { name: 'Goals of Port the API' });
    expect(coord.compareDocumentPosition(planLine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(section).queryByRole('button', { name: /^Goals:/ })).toBeNull();
  });

  it('keeps only the coordination line while reading and after a quiet plan answer', async () => {
    type PlanAnswer = Awaited<ReturnType<typeof api.plan>>;
    let settle: (value: PlanAnswer) => void = () => {};
    vi.spyOn(api, 'plan').mockReturnValue(new Promise<PlanAnswer>((resolve) => { settle = resolve; }));
    const view = viewOf({ session: child(), now: NOW, childRun: childRun() }, { programme: { slug: 'port-api', title: 'Port the API' } });
    const { container } = render(<ProgrammeSection view={view} />);
    const body = container.querySelector('[data-section="programme"] .insp-body')!;
    const coord = body.querySelector('.chat-coord')!;
    expect(coord).toHaveTextContent('coordinated from programme coordinator');
    expect([...body.children]).toEqual([coord]);
    await act(async () => { settle({ ok: true, plan: { program: 'port-api', planned: false, initiatives: [], epics: [], doneWhen: [] } }); });
    expect([...body.children]).toEqual([coord]);
  });

  it('coordination alone still shows, but does not ask for a plan', () => {
    const plan = vi.spyOn(api, 'plan');
    const view = viewOf({ session: child(), now: NOW, childRun: childRun() });
    const { container } = render(<ProgrammeSection view={view} />);
    expect(container.querySelector('[data-section="programme"] .chat-coord')).toHaveTextContent('port-api · wave 5 of 7');
    expect(plan).not.toHaveBeenCalled();
  });

  it('draws nothing for a session in no programme that works for nobody', () => {
    const { container } = render(<ProgrammeSection view={viewOf({ session: row(), now: NOW })} />);
    expect(container.innerHTML).toBe('');
  });
});

/** Rows of every kind whose facts the card must hold (the header's own fixtures' shapes, neutral names). */
const FACT_CASES: Record<string, FactInput> = {
  'a held dispatched child': {
    session: row({ child: { kind: 'child', runId: 40 }, held: 'program:port-api wave:5/7 run:40', status: 'busy',
      bucket: 'working', tasks: { done: 2, total: 5, running: 1, active: null } }),
    now: NOW, childRun: childRun(),
  },
  'a coordinator': {
    session: row({ id: 'lane-a-project-a', workspace: null, name: 'programme coordinator', role: 'coordinator', status: 'busy',
      bucket: 'working', branch: 'main', tasks: { done: 3, total: 7, running: 1, active: null } }),
    now: NOW,
  },
  'a cross-project review child': {
    session: row({ id: 'lane-b-project-b-ws-b', project: 'project-b', workspace: 'ws-b', name: 'ws-b',
      child: { kind: 'child', runId: 42 }, held: 'program:port-api wave:5/7 run:42', boardProject: 'project-a' }),
    now: NOW, childRun: { run: { ...RUN, id: 42, kind: 'review' }, coordinator: 'programme coordinator' }, workingOn: 'project-b',
  },
  'a plain workspace with a PR and a long branch': {
    session: row({ branch: 'feat/a-long-descriptive-branch-name',
      pr: { phase: 'open', number: 123, url: null, title: null, checks: 'pass', checkNames: null, ahead: 1, reason: null,
        checkedAt: NOW, mergedAt: null, retryAt: null } }),
    now: NOW,
  },
  'a limit-hit session whose swap was refused': {
    session: row({ wrapper: 'lane-c', home: 'lane-c', limits: { five: 97, seven: 64 },
      swapBlocked: { at: NOW - 600_000, reason: 'no eligible account has headroom' } }),
    now: NOW,
  },
  'a waiting session': {
    session: row({ bucket: 'attention', hookState: 'waiting', askSummary: 'Keep the old migration path?' }), now: NOW,
  },
  'an unreachable pane with every other marker too': {
    session: row({ substrate: { at: NOW - 60_000, text: 'tmux socket gone' }, limits: { five: 99, seven: null },
      swapBlocked: { at: NOW, reason: 'no headroom' }, unmeasured: ['uuid'] }),
    now: NOW,
  },
};

describe("the card holds every header fact but the name and the status, which stay in the header (A3, both skins)", () => {
  for (const skin of ['refined', 'instrument'] as const) {
    for (const width of [390, 1440]) {
      for (const [name, input] of Object.entries(FACT_CASES)) {
        it(`${skin} · ${width} px · ${name}`, () => {
          act(() => setSkin(skin));
          stubWidth(width);
          const view = viewOf(input);
          const { container } = render(
            <>
              <OverviewDoorsSection view={view} />
              <SessionSection view={view} />
              <ProgrammeSection view={view} />
            </>,
          );
          const text = visible(container);
          const named = new Set([...container.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')));
          for (const fact of headerFacts(sessionFacts(input))) {
            if (fact.key === 'name' || fact.key === 'status') continue;
            expect(text.includes(fact.text) || named.has(fact.text), `${fact.key}: ${fact.text}`).toBe(true);
          }
        });
      }
    }
  }
});

// A4: the card's body.
const ID = 'lane-a-project-a-ws-a';
const PR_ROW = row({
  pr: { phase: 'open', number: 123, url: null, title: null, checks: 'pass', checkNames: null, ahead: 1, reason: null,
    checkedAt: NOW, mergedAt: null, retryAt: null },
  child: { kind: 'child', runId: 40 }, held: 'program:port-api wave:5/7 run:40',
});
const TASKS: TaskItem[] = [{ id: '1', subject: 'build it', description: '', activeForm: 'building it', status: 'in_progress' }];
const MAIL: MailSummary[] = [{
  id: 1, deliveryId: 1, at: Date.now() - 30_000, fromId: 'coordinator', toId: ID, runId: 3, kind: 'question',
  subject: 'rebase first?', artifacts: [], state: 'delivered', attempts: 0, lastError: null,
  lastGate: null, gateCount: 0, gateSince: null, gateAt: null,
} as MailSummary];
const sectionIds = (c: HTMLElement): string[] => [...c.querySelectorAll('[data-section]')].map((e) => e.getAttribute('data-section')!);
const LANDING: ReactNode = <section data-section="landing" aria-label="Landing" />;

describe('OverviewSections composes the card in the spec\'s order (A4)', () => {
  beforeEach(() => {
    stubWidth(1440);
    act(() => navigate(`/s/${ID}`));
  });

  it('every section present draws in the spec\'s order, the landing slot after Programme, and no History or PR section', () => {
    act(() => {
      useFleetStore.setState({
        sessions: [PR_ROW],
        usage: [{ wrapper: 'lane-a', five: 12, seven: 64, ts: null, fiveResetAt: null, sevenResetAt: null, fiveRolledOver: false,
          sevenRolledOver: false, disabled: false, authDead: false } as never],
        roster: [{ id: 'lane-a', label: 'Lane A', hue: 'acct-1', homeAble: true } as never],
      });
      const s = getSessionStore(ID).getState();
      s.apply({ type: 'tasks', tasks: TASKS });
      s.apply({ type: 'mail', mail: MAIL });
      s.apply({ type: 'workflows', workflows: [], agents: [{
        id: 'h1', description: 'Measure h1', agentType: 'general-purpose', model: 'Sonnet', effort: 'high', state: 'running',
        startedAt: Date.now() - 60_000, endedAt: null, lastActivityAt: Date.now() - 1_000, tokens: null, summary: null, hasReport: false,
      }] } as never);
    });
    const view = viewOf({ session: PR_ROW, now: NOW, childRun: childRun() }, { programme: { slug: 'port-api', title: 'Port the API' } });
    const { container } = render(<OverviewSections view={view} landingSlot={LANDING} />);
    // Wave 231 (spec §2.8): no Routing and no Lane section; the lane's meter is the Session section's. Wave 232 (spec §2.8,
    // the operator's ruling of 2026-12-04): no Pull requests section either, though this session has an open, numbered PR,
    // and no control anywhere in the card opens the PR sheet: the command palette's "Open the pull request" is its door.
    expect(sectionIds(container)).toEqual([
      'overview', 'session', 'programme', 'landing', 'tasks', 'mail', 'helpers',
    ]);
    expect(container.querySelector('[data-section="pr"]'), 'no PR section').toBeNull();
    expect(container.querySelector('[data-command="session-pr"]'), 'no PR door in the card').toBeNull();
    expect(container.querySelector('.insp-pr, .keycap--pr'), 'no PR row or cap').toBeNull();
    expect(container.querySelector('[data-section="session"] .acct-row'), 'the lane meter, in Session').not.toBeNull();
    // The list sections are the card's: each carries its count.
    // Tasks' pill reads the running task's place over the total (wave 231).
    for (const [id, n] of [['tasks', '1 / 1'], ['mail', '1'], ['helpers', '1']] as const) {
      expect(container.querySelector(`[data-section="${id}"] .insp-count`)?.textContent, id).toBe(n);
    }
    // History is a door of the Overview section, never a section of its own.
    expect(container.querySelector('[data-section="history"]')).toBeNull();
    expect(within(container.querySelector<HTMLElement>('[data-section="overview"]')!).getByRole('button', { name: 'History' }))
      .toHaveAttribute('data-command', 'open-history');
  });

  // Wave H, task H2 (spec §2.7, D8 to D10). RED FIRST, and what each case catches:
  //   a heading that is text, or a fold that leaves the body drawn ........ "…the heading's one button folds and opens"
  //   Enter or Space not folding (a div, or a key handler of its own) .... "…by click, Enter and Space"
  //   a default other than D10's, or the Overview section folding ........ "…the defaults: Mail, Helpers, Routing and Lane folded"
  //   a fold kept per session or per mount, not per browser .............. "…the same on the next session"
  const fullCard = (): HTMLElement => {
    act(() => {
      useFleetStore.setState({
        sessions: [PR_ROW],
        usage: [{ wrapper: 'lane-a', five: 12, seven: 64, ts: null, fiveResetAt: null, sevenResetAt: null, fiveRolledOver: false,
          sevenRolledOver: false, disabled: false, authDead: false } as never],
        roster: [{ id: 'lane-a', label: 'Lane A', hue: 'acct-1', homeAble: true } as never],
      });
      const s = getSessionStore(ID).getState();
      s.apply({ type: 'tasks', tasks: TASKS });
      s.apply({ type: 'mail', mail: MAIL });
      s.apply({ type: 'workflows', workflows: [], agents: [{
        id: 'h1', description: 'Measure h1', agentType: 'general-purpose', model: 'Sonnet', effort: 'high', state: 'running',
        startedAt: Date.now() - 60_000, endedAt: null, lastActivityAt: Date.now() - 1_000, tokens: null, summary: null, hasReport: false,
      }] } as never);
    });
    const view = viewOf({ session: PR_ROW, now: NOW, childRun: childRun() }, { programme: { slug: 'port-api', title: 'Port the API' } });
    return render(<OverviewSections view={view} />).container;
  };
  const section = (c: HTMLElement, id: string): HTMLElement => c.querySelector<HTMLElement>(`[data-section="${id}"]`)!;
  const foldOf = (c: HTMLElement, id: string): HTMLButtonElement => section(c, id).querySelector<HTMLButtonElement>('h2 > button.insp-fold')!;
  /** Folded: the heading line only, its body empty and hidden. */
  const isFolded = (c: HTMLElement, id: string): boolean => {
    const s = section(c, id);
    const body = s.querySelector('.insp-body');
    const folded = foldOf(c, id).getAttribute('aria-expanded') === 'false';
    if (folded) {
      expect(body?.hasAttribute('hidden'), `${id}: hidden`).toBe(true);
      expect(body?.childNodes.length, `${id}: nothing drawn under the heading`).toBe(0);
      expect([...s.children].map((e) => e.tagName), `${id}: the heading line only`).toEqual(['H2', 'DIV']);
    } else {
      expect(body?.hasAttribute('hidden'), `${id}: shown`).toBe(false);
      expect(body?.childNodes.length, `${id}: its body drawn`).toBeGreaterThan(0);
    }
    return folded;
  };

  it('the defaults: Mail and Helpers folded, the rest open; the Overview section has no fold', () => {
    const c = fullCard();
    const folds = Object.fromEntries(
      ['session', 'programme', 'tasks', 'mail', 'helpers'].map((id) => [id, isFolded(c, id)]),
    );
    expect(folds).toEqual({
      session: false, programme: false, tasks: false, mail: true, helpers: true,
    });
    const overview = section(c, 'overview');
    expect(overview.querySelector('h2 button')).toBeNull();
    expect(overview.querySelector('.insp-fold')).toBeNull();
  });

  it("the heading's one button folds and opens its section, says so to a screen reader, and names the body it controls", () => {
    const c = fullCard();
    const button = screen.getByRole('button', { name: 'Helpers 1' });
    expect(button).toBe(foldOf(c, 'helpers'));
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button.getAttribute('aria-controls')).toBe(section(c, 'helpers').querySelector('.insp-body')!.id);
    // The heading holds the name, the count pill and the chevron, all inside the one button.
    expect(section(c, 'helpers').querySelector('h2')!.children).toHaveLength(1);
    expect(button.querySelector('.insp-count')?.textContent).toBe('1');
    expect(button.querySelector('.insp-fold-chevron svg')).not.toBeNull();
    expect(button.querySelector('.insp-fold-chevron')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(button);
    expect(isFolded(c, 'helpers')).toBe(false);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(button);
    expect(isFolded(c, 'helpers')).toBe(true);
  });

  it('by click, Enter and Space', async () => {
    const user = userEvent.setup();
    const c = fullCard();
    const tasks = foldOf(c, 'tasks');
    expect(isFolded(c, 'tasks')).toBe(false);
    await user.click(tasks);
    expect(isFolded(c, 'tasks')).toBe(true);
    tasks.focus();
    await user.keyboard('{Enter}');
    expect(isFolded(c, 'tasks')).toBe(false);
    await user.keyboard(' ');
    expect(isFolded(c, 'tasks')).toBe(true);
  });

  it('the fold is the same on the next session opened, and after a remount', () => {
    let c = fullCard();
    fireEvent.click(foldOf(c, 'session'));
    fireEvent.click(foldOf(c, 'mail'));
    cleanup();
    const NEXT = 'lane-a-project-a-ws-b';
    act(() => navigate(`/s/${NEXT}`));
    act(() => {
      useFleetStore.setState({ sessions: [{ ...PR_ROW, id: NEXT, workspace: 'ws-b' }] });
      const s = getSessionStore(NEXT).getState();
      s.apply({ type: 'mail', mail: MAIL });
      s.apply({ type: 'workflows', workflows: [], agents: [{
        id: 'h2', description: 'Measure h2', agentType: 'general-purpose', model: 'Sonnet', effort: 'high', state: 'running',
        startedAt: Date.now() - 60_000, endedAt: null, lastActivityAt: Date.now() - 1_000, tokens: null, summary: null, hasReport: false,
      }] } as never);
    });
    const view = viewOf({ session: { ...PR_ROW, id: NEXT, workspace: 'ws-b' }, now: NOW, childRun: childRun() });
    c = render(<OverviewSections view={view} />).container;
    expect(isFolded(c, 'session')).toBe(true);
    expect(isFolded(c, 'mail')).toBe(false);
    expect(isFolded(c, 'helpers')).toBe(true);
  });

  it('with nothing else to show, only the Overview doors and Session draw', () => {
    act(() => {
      useFleetStore.setState({ sessions: [], usage: null });
      const s = getSessionStore(ID).getState();
      s.apply({ type: 'tasks', tasks: [] });
      s.apply({ type: 'mail', mail: [] });
      s.apply({ type: 'workflows', workflows: [], agents: [] } as never);
    });
    const { container } = render(<OverviewSections view={viewOf(null, { session: null })} />);
    expect(sectionIds(container)).toEqual(['overview', 'session']);
  });
});
