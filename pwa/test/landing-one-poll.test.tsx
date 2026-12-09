// Desktop polish wave 216, fix round 1 (review 4533 F3, the coordinator's Q2 ruling): the landing line is polled ONCE per
// project, by the one `useLandingLines` call the fleet chrome holds, however many places are mounted that draw it. This
// renders the real chrome provider and the real `FleetCards` (a desk's left panel with a session open), over the real
// hook and the real poll primitive, with `api.landingLine` as the injected reader, and counts the reads: one per project
// the cards name, per mount and per poll tick, and none for a project they do not name.
//
// Wave 218 (plan wave E2) adds the session's overview card beside the left panel, its Landing section drawn from the same
// poll: a second call of the hook (in `FleetCards`, or in the card's `LandingSection`) reads a project again and reds it.
// Its review 4543 carry (FU2) pins the poll's SET: a listed project with no sessions and a line (from `/api/projects`, the
// cards' known projects) is polled and its card draws the marker; a project the tree does not name is never read, though
// the reader would answer a line for it. The set built without the known projects reds it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { useRef } from 'react';
import type { ReactNode } from 'react';
import type { FleetSession, UpdatesView } from '../../shared/api';
import { FleetCards } from '../src/fleet/FleetCards';
import { resetLandingLineOpen } from '../src/fleet/foldState';
import { LINE_TITLE } from '../src/fleet/landingWords';
import { LANDING_LINE_POLL_MS } from '../src/fleet/useLandingLines';
import { OverviewCard } from '../src/inspector/OverviewCard';
import { api } from '../src/lib/api';
import { resetAcks } from '../src/lib/seen';
import { createFleetStore } from '../src/stores/fleet';
import { renderFleet } from './fleetHost';
import { e, onlyView } from './landingLineFixture';
import { sess } from './rollupFixture';

const reads: string[] = [];
/** The projects whose line has an entry; every other project's line is empty. */
const LINED = new Set(['project-a', 'project-c', 'project-z']);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  resetLandingLineOpen();
  window.localStorage.clear();
  resetAcks();
  reads.length = 0;
  vi.spyOn(api, 'updates').mockReturnValue(new Promise<UpdatesView>(() => {}));
  vi.spyOn(api, 'projects').mockResolvedValue({
    roots: [], projects: ['project-a', 'project-b', 'project-c'].map((name) => ({ name, workdir: `/w/${name}` })),
  });
  vi.spyOn(api, 'landingLine').mockImplementation((project: string) => {
    reads.push(project);
    const entries = LINED.has(project) ? [{ ...e(104), project }] : [];
    return Promise.resolve({ ok: true, ...onlyView(entries, { project }) } as never);
  });
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const flush = async (): Promise<void> => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const count = (p: string): number => reads.filter((r) => r === p).length;
const counts = (): Record<string, number> => ({ a: count('project-a'), b: count('project-b'), c: count('project-c') });
const OPEN: FleetSession = { ...sess('lane-a-one', 'project-a'), pr: { number: 104 } as FleetSession['pr'] };
/** `listed`: a pools frame has arrived, which is what starts the `/api/projects` read (`useProjectRows`), so the cards
 *  know the listed projects; without one the cards name the sessions' projects only. */
const fleetStore = (listed = false): ReturnType<typeof createFleetStore> => {
  const store = createFleetStore({
    makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket,
  });
  store.setState({
    conn: 'open', fleetFrameSeen: true, runsFrameSeen: true, runs: [], sessions: [OPEN, sess('lane-b-one', 'project-b')],
    ...(listed ? { pools: { listed: true, byProject: {}, enforcement: 'enforced' as const } } : {}),
  });
  return store;
};

/** A desk: the left panel's cards, and the open session's overview card as a column beside its chat. */
function Desk(): ReactNode {
  const chatRef = useRef<HTMLElement>(null);
  return (
    <>
      <FleetCards selectedId="lane-a-one" onOpen={() => {}} />
      <main ref={chatRef} className="chat" />
      <OverviewCard
        inputs={{ session: OPEN, status: null, statusUpdatedAt: null, onInterrupt: () => {}, onBack: () => {} }}
        placement="column"
        chatRef={chatRef}
      />
    </>
  );
}

describe('one landing poll per project (wave 216, review 4533 F3; wave 218, the card\'s section)', () => {
  it('a desk with the left panel and a session open, its card\'s Landing section drawn, reads each project once on mount and once per tick', async () => {
    renderFleet(<Desk />, fleetStore());
    await flush();
    const s = document.querySelector<HTMLElement>('#overview [data-section="landing-line"]');
    expect(s, 'the card\'s Landing section is drawn').not.toBeNull();
    // The session's own row (round 1, A4): the line opened, its PR's row marked, not the rolled-up summary's words.
    fireEvent.click(within(s!).getByRole('button', { name: LINE_TITLE }));
    const mine = [...s!.querySelectorAll('[data-mine]')];
    expect(mine.map((r) => r.querySelector('.landing-line-pr')?.textContent), 'the session\'s PR row is marked').toEqual(['#104']);
    expect([...new Set(reads)].sort(), 'only the projects the cards name').toEqual(['project-a', 'project-b']);
    expect(counts(), 'one read each on mount').toEqual({ a: 1, b: 1, c: 0 });
    await act(async () => { vi.advanceTimersByTime(LANDING_LINE_POLL_MS); });
    await flush();
    expect(counts(), 'one more read each per poll tick').toEqual({ a: 2, b: 2, c: 0 });
    await act(async () => { vi.advanceTimersByTime(LANDING_LINE_POLL_MS); });
    await flush();
    expect(counts(), 'and one more on the next').toEqual({ a: 3, b: 3, c: 0 });
    expect([...new Set(reads)].sort(), 'still only the projects the cards name').toEqual(['project-a', 'project-b']);
  });

  it('the poll\'s set (FU2): a listed project with no sessions is polled, once per tick, and its marker drawn; a project the tree does not name is never read', async () => {
    renderFleet(<Desk />, fleetStore(true));
    await flush();
    expect(vi.mocked(api.projects), 'the pools frame started the projects read').toHaveBeenCalled();
    await flush();
    // The listed projects land after the first read, and a changed set is read again at once (R4): the count starts here.
    expect(count('project-c'), 'the listed project with no sessions is read').toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Landing line of project-c: 1 in the landing line' }), 'its marker').toBeTruthy();
    expect(document.querySelector('#overview [data-section="landing-line"]'), 'the card\'s Landing section').not.toBeNull();
    expect(count('project-z'), 'a project the tree does not name, on mount').toBe(0);
    reads.length = 0;
    await act(async () => { vi.advanceTimersByTime(LANDING_LINE_POLL_MS); });
    await flush();
    expect(counts(), 'one read each per poll tick').toEqual({ a: 1, b: 1, c: 1 });
    expect(count('project-z'), 'a project the tree does not name').toBe(0);
    expect(screen.queryByRole('button', { name: /^Landing line of project-z/ })).toBeNull();
  });
});
