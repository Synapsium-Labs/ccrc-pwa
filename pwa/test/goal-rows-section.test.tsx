// The overview card's goal rows, drawn (desktop polish wave 233; spec 2026-11-29 §2.8, "Programme lists its goals"): the rows
// and their names, the link to the pinned spec at each goal (the Docs drawer under the session screen), text rows with no spec,
// four rows then See all to the Work map, the failed line, and the one new read the card makes, bounded by the section's fold:
// a folded section asks nothing, and a move of the plan key asks exactly once more. Neutral names only: the repository is public.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { WORK_GROUPS, type WorkEpicView, type WorkGroup, type WorkMapView } from '../../shared/plan';
import type { GoalsView } from '../../shared/ledgers';
import { sessionFacts } from '../src/fleet/sessionFacts';
import { ProgrammeSection } from '../src/inspector/ProgrammeSection';
import { setSectionFolded } from '../src/inspector/sectionFold';
import { api } from '../src/lib/api';
import { DocsDrawerOpenerContext } from '../src/session/docsDrawerOpener';
import { sessionHeaderView } from '../src/session/sessionHeaderView';
import { useFleetStore } from '../src/stores/fleet';
import { fleetSession } from './fleetFixture';
import { runRow, waitingView } from './ledgersFixture';

const coordinator = fleetSession({ role: 'coordinator' });

const SLUG = 'prog-a';
const SPEC = 'docs/superpowers/specs/2026-11-01-prog-a-design.md';
const SPEC_HREF = '/docs/project-a/specs/2026-11-01-prog-a-design.md';

const zero = (): Record<WorkGroup, number> => Object.fromEntries(WORK_GROUPS.map((g) => [g, 0])) as Record<WorkGroup, number>;
const epic = (key: string, done: number, total: number, over: Partial<WorkEpicView> = {}): WorkEpicView => ({
  key, title: `Epic ${key}`, done, total, url: null, dropped: false, checkpointsMet: 0, checkpointsTotal: 0, checkpoints: [], items: [], ...over,
});
const work = (epics: WorkEpicView[]): WorkMapView => ({
  source: 'plan', end: null, verdicts: 'read', counts: zero(), items: [], phases: [], notInPhase: [], epics, initiatives: [],
  doneWhen: [], beforePlan: null, runs: null,
});
const answer = (epics: WorkEpicView[]) =>
  ({ ok: true as const, plan: { program: SLUG, planned: true, initiatives: [], epics: [], doneWhen: [] }, work: work(epics) });
const goals = (specPath: string | null): GoalsView => ({ program: SLUG, specPath, inShort: null, inShortAt: null, modifications: [] } as GoalsView);

const FIVE = [
  epic('readable-chats', 17, 22, { title: 'Readable session chats' }),
  epic('dropped-one', 1, 2, { dropped: true }),
  epic('done-one', 5, 5, { title: 'Finished goal' }),
  epic('empty-one', 0, 0, { title: 'Goal with no tickets' }),
  epic('long-one', 1, 3, { title: 'A goal whose title runs on '.repeat(8).trim() }),
];

function frames(state: 'working' | 'done' = 'working', spec: string | null = SPEC): void {
  act(() => useFleetStore.setState({
    runsFrameSeen: true,
    runs: [runRow({ id: 7, program: SLUG, state, homeProject: 'project-a' } as Parameters<typeof runRow>[0])],
    waiting: waitingView({ goals: [goals(spec)] }),
  }));
}

const section = (programme: { slug: string; title: string } | null = { slug: SLUG, title: 'Programme A' }) => (
  <ProgrammeSection view={sessionHeaderView({
    session: null, status: 'idle', statusUpdatedAt: null, now: 0, finePointer: true, programme,
  })} />
);

beforeEach(() => frames());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  act(() => useFleetStore.setState({ runs: [], runsFrameSeen: false, waiting: null }));
});

describe('the goal rows', () => {
  it('one row per goal in plan order, dropped out, each a link to the pinned spec at that goal with its counts on hover', async () => {
    vi.spyOn(api, 'plan').mockResolvedValue(answer(FIVE));
    render(section());
    expect(screen.queryByRole('button', { name: 'Goals: Programme A' })).toBeNull();
    const list = await screen.findByRole('list', { name: 'Goals of Programme A' });
    const links = within(list).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('aria-label'))).toEqual([
      'Readable session chats, 77%, 17 of 22 tickets done',
      'Finished goal, 100%, 5 of 5 tickets done',
      'Goal with no tickets, no tickets yet',
      `${FIVE[4]!.title}, 33%, 1 of 3 tickets done`,
    ]);
    expect(links[0]).toHaveAttribute('href', `${SPEC_HREF}#readable-chats`);
    expect(links[0]).toHaveAttribute('title', 'Readable session chats\n17 of 22 tickets done');
    expect(links[3]).toHaveAttribute('title', `${FIVE[4]!.title}\n1 of 3 tickets done`);
    expect(links[0]).toHaveTextContent('Readable session chats77%');
    expect(links[2]).toHaveTextContent('none yet');
    expect(within(list).queryByText('Epic dropped-one')).toBeNull();
  });

  it('with no pinned spec the rows are text with the same names, and no link', async () => {
    frames('working', null);
    vi.spyOn(api, 'plan').mockResolvedValue(answer(FIVE.slice(0, 1)));
    render(section());
    const list = await screen.findByRole('list', { name: 'Goals of Programme A' });
    expect(within(list).queryByRole('link')).toBeNull();
    expect(within(list).getByText('Readable session chats, 77%, 17 of 22 tickets done')).toHaveClass('sr-only');
  });

  it('under the session screen a plain click opens the Docs drawer at that goal', async () => {
    vi.spyOn(api, 'plan').mockResolvedValue(answer(FIVE.slice(0, 1)));
    const opener = vi.fn();
    render(<DocsDrawerOpenerContext.Provider value={opener}>{section()}</DocsDrawerOpenerContext.Provider>);
    const link = await screen.findByRole('link', { name: /^Readable session chats/ });
    fireEvent.click(link);
    expect(opener).toHaveBeenCalledWith(`${SPEC_HREF}#readable-chats`, link);
  });

  it('four rows, then See all, which links the programme screen (it opens on its Work map tab)', async () => {
    vi.spyOn(api, 'plan').mockResolvedValue(answer(Array.from({ length: 30 }, (_, i) => epic(`k${i}`, i, 30))));
    render(section());
    const list = await screen.findByRole('list', { name: 'Goals of Programme A' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
    const all = screen.getByRole('link', { name: 'See all 30 goals on the Work map' });
    expect(all).toHaveAttribute('href', '/programmes/prog-a');
    expect(all).toHaveTextContent('See all');
  });

  it('one goal past four is enough for See all', async () => {
    vi.spyOn(api, 'plan').mockResolvedValue(answer(Array.from({ length: 5 }, (_, i) => epic(`k${i}`, i, 5))));
    render(section());
    const list = await screen.findByRole('list', { name: 'Goals of Programme A' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByRole('link', { name: 'See all 5 goals on the Work map' })).toHaveAttribute('href', '/programmes/prog-a');
  });

  it('four rows or fewer draw no See all', async () => {
    vi.spyOn(api, 'plan').mockResolvedValue(answer(FIVE));
    render(section());
    await screen.findByRole('list', { name: 'Goals of Programme A' });
    expect(screen.queryByRole('link', { name: /^See all/ })).toBeNull();
  });

  it('a failed read with nothing held draws one quiet line and no list', async () => {
    vi.spyOn(api, 'plan').mockRejectedValue(new TypeError('offline'));
    render(section());
    expect(await screen.findByText('The plan could not be read.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it.each([
    ['an older server', { ok: true as const, plan: answer([]).plan }, 'This server does not show plan goals.'],
    ['no plan (the runs fallback)', {
      ok: true as const, plan: { ...answer([]).plan, planned: false },
      work: { ...work([epic('a', 1, 2)]), source: 'runs' as const, runs: { items: [], waves: null } },
    }, 'No plan yet.'],
    ['a plan with all goals dropped', answer([epic('a', 1, 2, { dropped: true })]), 'No goals in the plan.'],
  ])('draws one quiet line while reading and after %s, even for a coordinator with no clause', async (_, result, line) => {
    type PlanAnswer = Awaited<ReturnType<typeof api.plan>>;
    let settle: (value: PlanAnswer) => void = () => {};
    vi.spyOn(api, 'plan').mockReturnValue(new Promise<PlanAnswer>((resolve) => { settle = resolve; }));
    const view = sessionHeaderView({
      session: coordinator, status: 'idle', statusUpdatedAt: null, now: 0, finePointer: true,
      facts: sessionFacts({ session: coordinator, now: 0 }), programme: { slug: SLUG, title: 'Programme A' },
    });
    const { container } = render(<ProgrammeSection view={view} />);
    expect(container.querySelector('.insp-body')?.textContent).toBe('Reading the plan…');
    await act(async () => { settle(result); });
    expect(container.querySelector('.insp-body')?.textContent).toBe(line);
  });
});

describe('the read, bounded by the fold (the one new read the card makes)', () => {
  it('a session without a programme makes no plan read', () => {
    const plan = vi.spyOn(api, 'plan').mockResolvedValue(answer(FIVE));
    const { container } = render(section(null));
    expect(container.querySelector('[data-section="programme"]')).toBeNull();
    expect(plan).not.toHaveBeenCalled();
  });

  it('a folded section asks nothing, and unfolding asks once', async () => {
    act(() => setSectionFolded('programme', true));
    const plan = vi.spyOn(api, 'plan').mockResolvedValue(answer(FIVE));
    render(section());
    frames('done');
    expect(plan).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Programme/ }));
    await screen.findByRole('list', { name: 'Goals of Programme A' });
    expect(plan).toHaveBeenCalledTimes(1);
    expect(plan).toHaveBeenCalledWith(SLUG);
  });

  it('switching programme while open clears the last programme’s rows and reads the new plan once', async () => {
    type PlanAnswer = Awaited<ReturnType<typeof api.plan>>;
    let settle: (value: PlanAnswer) => void = () => {};
    const plan = vi.spyOn(api, 'plan').mockResolvedValueOnce(answer(FIVE))
      .mockReturnValueOnce(new Promise<PlanAnswer>((resolve) => { settle = resolve; }));
    const { rerender } = render(section());
    await screen.findByRole('list', { name: 'Goals of Programme A' });
    rerender(section({ slug: 'prog-b', title: 'Programme B' }));
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByText('Readable session chats')).toBeNull();
    expect(plan.mock.calls).toEqual([[SLUG], ['prog-b']]);
    const next = answer([epic('new-goal', 1, 2)]);
    await act(async () => { settle({ ...next, plan: { ...next.plan, program: 'prog-b' } }); });
    const list = await screen.findByRole('list', { name: 'Goals of Programme B' });
    expect(within(list).getByText('Epic new-goal')).toBeInTheDocument();
    expect(plan.mock.calls).toEqual([[SLUG], ['prog-b']]);
  });

  it('unfolding again asks once more, with no read while refolded', async () => {
    act(() => setSectionFolded('programme', true));
    const plan = vi.spyOn(api, 'plan').mockResolvedValue(answer(FIVE));
    render(section());
    const heading = screen.getByRole('button', { name: /Programme/ });
    expect(plan).not.toHaveBeenCalled();
    fireEvent.click(heading);
    await screen.findByRole('list', { name: 'Goals of Programme A' });
    expect(plan.mock.calls).toEqual([[SLUG]]);
    fireEvent.click(heading);
    expect(screen.queryByRole('list')).toBeNull();
    frames('done');
    expect(plan.mock.calls).toEqual([[SLUG]]);
    fireEvent.click(heading);
    await screen.findByRole('list', { name: 'Goals of Programme A' });
    expect(plan.mock.calls).toEqual([[SLUG], [SLUG]]);
  });

  it('open, it asks once on arrival, once per move of the plan key, and not for a frame that moves nothing of this programme', async () => {
    const plan = vi.spyOn(api, 'plan').mockResolvedValue(answer(FIVE));
    render(section());
    await screen.findByRole('list', { name: 'Goals of Programme A' });
    expect(plan).toHaveBeenCalledTimes(1);
    act(() => useFleetStore.setState({ waiting: waitingView({ goals: [goals(SPEC)] }) }));
    act(() => useFleetStore.setState((s) => ({ runs: [...s.runs, runRow({ id: 9, program: 'another-programme' })] })));
    expect(plan).toHaveBeenCalledTimes(1);
    frames('done');
    await waitFor(() => expect(plan).toHaveBeenCalledTimes(2));
    await act(async () => { await Promise.resolve(); });
    expect(plan).toHaveBeenCalledTimes(2);
  });
});
