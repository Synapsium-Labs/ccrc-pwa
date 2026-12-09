// Collaboration section 3, fix round 1 (review 5129, F9): the work-state card is mounted where the plan puts it, and the
// client asks the one path. The session page's Overview card draws it, folded from its heading (wave 241, spec 2.9: it no
// longer sits in the chat's strips); the run page draws it always, for that run only (F3). The harnesses are
// `hibernate-wake.test.tsx`'s (the session page) and `run-detail.test.tsx`'s (the run page). Neutral names only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { FleetSession, RunRecordAnswer, RunSpend, RunSummary } from '../../shared/api';
import { ApiError, api, createApi } from '../src/lib/api';
import { navigate } from '../src/lib/router';
import { SessionScreen } from '../src/screens/SessionScreen';
import { RunDetailScreen } from '../src/screens/RunDetailScreen';
import { WORK_STATE_WORDS } from '../src/session/workStateWords';
import { createSessionStore } from '../src/stores/session';
import { createFleetStore } from '../src/stores/fleet';
import { fleetSession } from './fleetFixture';
import { runRow } from './ledgersFixture';
import { TEST_ROSTER } from './rosterFixture';

vi.mock('react-virtuoso', async () => {
  const React = await import('react');
  return {
    Virtuoso: (props: { totalCount: number; itemContent: (i: number) => ReactNode }) =>
      React.createElement('div', { 'data-testid': 'virtuoso' },
        Array.from({ length: props.totalCount }, (_, i) =>
          React.createElement('div', { key: i }, props.itemContent(i)))),
  };
});

const ID = 'project-a-quiet-basin';
const RUN = 410;
const GOAL = 'ship the mounts case';
const view = (runId: number | null, goal: string | null = GOAL): unknown => ({
  sessionId: ID, run: runId === null ? null : { id: runId, program: 'programme-a', wave: 2, closed: false }, printable: goal !== null, thread: { kind: 'none' },
  state: { goal, phase: null, reason: null, phaseAt: null, tried: [], artifacts: [], updatedAt: goal === null ? null : 1, unreadable: 0 },
});
const fakeSocket = (): WebSocket =>
  ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket;

beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 }))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); history.replaceState(null, '', '/'); });

describe('the client asks the one path', () => {
  it('api.workState(id) is GET /api/sessions/<id>/work-state', async () => {
    const seen: string[] = [];
    const f = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(`${init?.method ?? 'GET'} ${String(input)}`);
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    await createApi(f as unknown as typeof fetch).workState(ID);
    expect(seen).toEqual([`GET /api/sessions/${ID}/work-state`]);
  });
});

describe('the session page mounts the card', () => {
  // Wave 241 (spec 2.9): the session page no longer draws Work state under the chat. Its Overview card holds it, folded
  // from its heading, so the goal shows once the heading is opened. A desk column (a 1400 px pane) is where the card is open.
  it('a session with a state shows its Work state in the Overview card, folded until opened, and not in the chat', async () => {
    const read = vi.spyOn(api, 'workState').mockResolvedValue(view(RUN));
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: /min-width/.test(q), media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true, get(this: HTMLElement) { return this.classList.contains('session-pane') ? 1400 : 0; },
    });
    try {
      const store = createSessionStore(ID, { makeSocket: fakeSocket, api: { prompt: vi.fn().mockResolvedValue(undefined) } });
      const fleet = createFleetStore();
      const row: FleetSession = fleetSession({ id: ID, project: 'project-a', workdir: '/w/project-a', wrapper: 'lane-a', home: 'lane-a' });
      act(() => { fleet.setState({ roster: TEST_ROSTER, conn: 'open', sessions: [row] }); });
      // The card's sections read the open session from the route.
      act(() => { navigate(`/s/${ID}`); });
      const { container } = render(<SessionScreen id={ID} store={store} fleet={fleet} />);
      const heading = await screen.findByRole('button', { name: /^Work state/ });
      expect(read).toHaveBeenCalledWith(ID);
      expect(heading.getAttribute('aria-expanded'), 'folded by default').toBe('false');
      expect(screen.queryByText(GOAL)).toBeNull();
      act(() => { fireEvent.click(heading); });
      expect(await screen.findByText(GOAL)).toBeInTheDocument();
      const section = container.querySelector('[data-section="work-state"]')!;
      expect(section, 'drawn by the card').not.toBeNull();
      expect(container.querySelector('.chat')!.contains(section), 'and not in the chat').toBe(false);
      expect(container.querySelector(`[data-work-state="${ID}"]`), 'the run page\'s own frame is not drawn here').toBeNull();
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
    }
  });
});

describe('the run page mounts the card, for its own run', () => {
  const run = (): RunSummary => ({
    ...runRow({ id: RUN, program: 'programme-a' }),
    programTitle: 'Programme A', project: 'project-a', homeProject: 'project-a', workspace: null, branch: null, reviews: null,
    openedAt: 1, dispatchedAt: 2, handoffCommit: null, items: { done: 0, total: 0 }, unreadMail: 0,
    resumed: false, clearedAt: null, dispatchStartedAt: null, lastMoveAt: 3, sessionId: ID,
  }) as unknown as RunSummary;
  const unmeasured: RunSpend = { measured: false, reason: 'no-sweep' };
  const open = async (r: RunSummary): Promise<HTMLElement> => {
    const record: RunRecordAnswer = { ok: true, run: r, events: [], reviewedBy: [], olderEvents: 0 };
    vi.spyOn(api, 'runRecord').mockResolvedValue(record);
    vi.spyOn(api, 'run').mockResolvedValue({ ok: true, run: r, spend: unmeasured });
    vi.spyOn(api, 'runItems').mockResolvedValue({ ok: true, items: [] });
    vi.spyOn(api, 'runSignals').mockRejectedValue(new ApiError(404, { ok: false }));
    vi.spyOn(api, 'goals').mockRejectedValue(new ApiError(404, { ok: false }));
    const makeSocket = (): WebSocket => ({ close() {}, set onopen(_v: unknown) {}, set onmessage(_v: unknown) {}, set onclose(_v: unknown) {}, set onerror(_v: unknown) {} }) as unknown as WebSocket;
    const { container } = render(<RunDetailScreen id={r.id} store={createFleetStore({ makeSocket })} />);
    await screen.findByRole('heading', { level: 1, name: `Run ${r.id}` });
    return container;
  };

  it('the worker\'s state for this run is drawn', async () => {
    const read = vi.spyOn(api, 'workState').mockResolvedValue(view(RUN));
    const container = await open(run());
    await screen.findByText(GOAL);
    expect(read).toHaveBeenCalledWith(ID);
    expect(container.querySelector(`[data-work-state="${ID}"]`)).not.toBeNull();
  });

  it('a worker that moved to the next run: the page says so and does not draw that run\'s state as its own (F3)', async () => {
    vi.spyOn(api, 'workState').mockResolvedValue(view(RUN + 1));
    await open(run());
    await screen.findByText(`This session now works run ${RUN + 1} (programme-a, wave 2), so its work state is not shown for run ${RUN}.`);
    expect(screen.queryByText(GOAL)).toBeNull();
  });

  it('a worker that keeps no state for this run: the page still draws the card, with its empty line (review 5147 F8: mode always)', async () => {
    const read = vi.spyOn(api, 'workState').mockResolvedValue(view(RUN, null));
    const container = await open(run());
    await screen.findByText(WORK_STATE_WORDS.empty);
    expect(read).toHaveBeenCalledWith(ID);
    expect(container.querySelector(`[data-work-state="${ID}"]`)).not.toBeNull();
  });
});
