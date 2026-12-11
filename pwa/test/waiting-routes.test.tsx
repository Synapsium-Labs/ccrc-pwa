// The two ladder arms of the Waiting on you routes (desktop-polish PL5a, D-7712): `WaitingRoute` and `ItemRoute` read the
// fleet store, call the api, and navigate; the screens they render take props only. The store is the test's own.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '../src/lib/apiError';
import { api } from '../src/lib/api';
import { createFleetStore } from '../src/stores/fleet';
import { ROUTES, callParamOf, callPath, matchRoute } from '../src/lib/routes';
import { ItemListColumn, ItemRoute, ItemRouteAt, WaitingRoute } from '../src/ledgers/WaitingRoutes';
import { navigate, useLocation } from '../src/lib/router';
import { refetchWaiting } from '../src/ledgers/waitingStore';
import { forgetItemReads } from '../src/ledgers/itemReads';
import { SAVED_ROWS_WORD, itemPath } from '../src/ledgers/ledgerWords';
import { run as runFixture } from './rollupFixture';
import { fleetSession } from './fleetFixture';
import { MIN, NOW, itemView, runRow, waitingView } from './ledgersFixture';
import type { MigrationView } from '../../shared/plan';
import { MIGRATION_BODY_TEXT } from '../src/ledgers/migrationWords';

const makeSocket = (): WebSocket => ({ close() {}, set onopen(_v: unknown) {}, set onmessage(_v: unknown) {}, set onclose(_v: unknown) {}, set onerror(_v: unknown) {} }) as unknown as WebSocket;
const mk = () => createFleetStore({ makeSocket });

// Every case starts with nothing saved on the device: a read now saves the list (console speed C4), and a copy left by one
// case would be the next store's cold-start copy.
beforeEach(() => { window.localStorage.clear(); vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); })); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); history.replaceState(null, '', '/'); forgetItemReads(); });

describe('ItemRoute', () => {
  it('a tick calls the route with the typed answer, then reads the list again', async () => {
    const store = mk();
    const item = itemView({ id: 7, kind: 'value', title: 'Review rounds' });
    act(() => store.setState({ waiting: waitingView({ items: [item] }) }));
    const checking = itemView({ id: 7, kind: 'value', title: 'Review rounds', state: 'checking' });
    const tick = vi.spyOn(api, 'tickItem').mockResolvedValue({ ok: true, item: checking });
    const reread = vi.spyOn(api, 'waiting').mockResolvedValue({ ok: true, waiting: waitingView({ items: [checking] }) });
    render(<ItemRoute id={7} store={store} />);
    fireEvent.change(screen.getByRole('textbox', { name: /your value/i }), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark done' }));
    await waitFor(() => expect(reread).toHaveBeenCalledTimes(1));
    expect(tick).toHaveBeenCalledWith(7, '4');
    await waitFor(() => expect(store.getState().waiting?.items[0]?.state).toBe('checking'));
  });

  it('a Do item ticks with no answer argument at all', async () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 8 })] }) }));
    const tick = vi.spyOn(api, 'tickItem').mockResolvedValue({ ok: true, item: itemView({ id: 8, state: 'checking' }) });
    vi.spyOn(api, 'waiting').mockResolvedValue({ ok: true, waiting: waitingView() });
    render(<ItemRoute id={8} store={store} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark done' }));
    await waitFor(() => expect(tick).toHaveBeenCalledTimes(1));
    expect(tick.mock.calls[0]).toEqual([8]);
  });

  it('a Do item ticked with a note carries the note to the route (D-8931)', async () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 8 })] }) }));
    const tick = vi.spyOn(api, 'tickItem').mockResolvedValue({ ok: true, item: itemView({ id: 8, state: 'checking', answer: 'Done at noon.' }) });
    vi.spyOn(api, 'waiting').mockResolvedValue({ ok: true, waiting: waitingView() });
    render(<ItemRoute id={8} store={store} />);
    fireEvent.change(screen.getByRole('textbox', { name: /note to the coordinator/i }), { target: { value: 'Done at noon.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark done' }));
    await waitFor(() => expect(tick).toHaveBeenCalledTimes(1));
    expect(tick.mock.calls[0]).toEqual([8, 'Done at noon.']);
  });

  it('a refused tick shows its sentence and reads nothing again', async () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 9 })] }) }));
    vi.spyOn(api, 'tickItem').mockRejectedValue(new ApiError(409, { ok: false, error: 'not-open' }));
    const reread = vi.spyOn(api, 'waiting');
    render(<ItemRoute id={9} store={store} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark done' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/not open any more/);
    expect(reread).not.toHaveBeenCalled();
  });

  it('Dismiss is offered only once the runs frame says the programme has no open run', () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 3, program: 'prog-a' })] }) }));
    const view = render(<ItemRoute id={3} store={store} />);
    // No runs frame yet: the programme's runs are unknown, so they count as open and the button is not offered.
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    act(() => store.setState({ runsFrameSeen: true, runs: [runRow({ id: 1, program: 'prog-a', state: 'working' })] }));
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    act(() => store.setState({ runs: [runRow({ id: 1, program: 'prog-a', state: 'done' }), runRow({ id: 2, program: 'prog-b', state: 'working' })] }));
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
    view.unmount();
  });

  it('Dismiss calls the route, reads the list again and goes back to the list', async () => {
    const store = mk();
    act(() => store.setState({ runsFrameSeen: true, runs: [], waiting: waitingView({ items: [itemView({ id: 3 })] }) }));
    const dismiss = vi.spyOn(api, 'dismissItem').mockResolvedValue({ ok: true, item: itemView({ id: 3, state: 'dismissed' }) });
    vi.spyOn(api, 'waiting').mockResolvedValue({ ok: true, waiting: waitingView() });
    history.replaceState(null, '', '/waiting/3');
    render(<ItemRoute id={3} store={store} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(location.pathname).toBe('/waiting'));
    expect(dismiss).toHaveBeenCalledWith(3);
    expect(api.waiting).toHaveBeenCalledTimes(1); // the re-read after the move
  });

  it('a tick\'s re-read starts after a focus read already on the wire, so the list shows the tick', async () => {
    const store = mk();
    const open = itemView({ id: 7 });
    const checking = itemView({ id: 7, state: 'checking', tickedAt: NOW - MIN });
    act(() => store.setState({ waiting: waitingView({ items: [open] }) }));
    let release!: (v: { ok: true; waiting: ReturnType<typeof waitingView> }) => void;
    const first = new Promise<{ ok: true; waiting: ReturnType<typeof waitingView> }>((r) => { release = r; });
    const read = vi.spyOn(api, 'waiting').mockReturnValueOnce(first)
      .mockResolvedValueOnce({ ok: true, waiting: waitingView({ items: [checking] }) });
    const tick = vi.spyOn(api, 'tickItem').mockResolvedValue({ ok: true, item: checking });
    render(<ItemRoute id={7} store={store} />);
    void refetchWaiting(store, api.waiting, true); // the focus read, on the wire and not yet answered
    fireEvent.click(screen.getByRole('button', { name: 'Mark done' }));
    await waitFor(() => expect(tick).toHaveBeenCalledTimes(1));
    await act(async () => { await Promise.resolve(); });
    expect(read).toHaveBeenCalledTimes(1); // the tick's read waits behind it
    await act(async () => { release({ ok: true, waiting: waitingView({ items: [open] }) }); });
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(store.getState().waiting?.items[0]?.state).toBe('checking'));
  });

  // Desktop-polish PL10 (D-7952; D26): the route hands the band the programme view's path, the pinned spec's Docs address (the
  // one Goals builds) and the home project a document path in the text opens in.
  it("hands the band the programme's view, its pinned spec and its home project", () => {
    const store = mk();
    const spec = 'docs/superpowers/specs/2026-10-31-prog-a-design.md';
    act(() => store.setState({
      runsFrameSeen: true, fleetFrameSeen: true, sessions: [],
      runs: [runRow({ id: 1, program: 'prog-a', programTitle: 'Programme A', homeProject: 'project-a' } as never)],
      waiting: waitingView({
        items: [itemView({ id: 7, program: 'prog-a', why: 'Read docs/superpowers/plans/p.md.' })],
        goals: [{ program: 'prog-a', specPath: spec, inShort: null, inShortAt: null, modifications: [] }],
      }),
    }));
    render(<ItemRoute id={7} store={store} />);
    const band = document.querySelector<HTMLElement>('.wi-band')!;
    expect(within(band).getByRole('link', { name: 'Programme A' }).getAttribute('href')).toBe('/programmes/prog-a');
    expect(within(band).getByRole('link', { name: 'Spec for Programme A' }).getAttribute('href')).toBe('/docs/project-a/specs/2026-10-31-prog-a-design.md');
    expect(screen.getByRole('link', { name: 'docs/superpowers/plans/p.md' }).getAttribute('href')).toBe('/docs/project-a/plans/p.md');
  });

  it('finds a recently cleared item, and says so when the list does not hold it', () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ cleared: [itemView({ id: 5, state: 'done', title: 'Approve it' })] }) }));
    const view = render(<ItemRoute id={5} store={store} />);
    expect(screen.getByRole('heading', { name: 'Approve it' })).toBeTruthy();
    view.unmount();
    render(<ItemRoute id={6} store={store} />);
    expect(screen.getByText('That item is not on the list any more.')).toBeTruthy();
  });

  it('before the first update it says it is waiting, never that the item is gone', () => {
    render(<ItemRoute id={5} store={mk()} />);
    expect(screen.getAllByRole('status').map((s) => s.textContent)).toEqual(['', expect.stringMatching(/first update/i)]);
    expect(screen.queryByText('That item is not on the list any more.')).toBeNull();
  });
});

describe('WaitingRoute', () => {
  it('waits for the fleet frame before it calls the list empty or lists a session\'s question', () => {
    const store = mk();
    // The order of a cold start: the waiting frame first, the fleet frame after.
    act(() => store.setState({ waiting: waitingView(), sessions: [fleetSession({ id: 'project-a-ask', bucket: 'attention', title: 'A question' })] }));
    const view = render(<WaitingRoute store={store} />);
    // The snapshot's rows are not a fact yet: since console speed C4 (spec §2.6, D16) they are drawn, marked as the device's
    // and not current, never as the live rows (so never "Nothing needs you" on their say-so).
    expect(screen.getAllByRole('status').map((s) => s.textContent)).toContain(SAVED_ROWS_WORD);
    expect(screen.queryByText('Nothing needs you.')).toBeNull();
    act(() => store.setState({ fleetFrameSeen: true }));
    expect(screen.getByRole('button', { name: /A question/ })).toBeTruthy();
    expect(screen.queryByText(SAVED_ROWS_WORD)).toBeNull();
    view.unmount();
  });

  it('a programme is not called ended before the runs frame lands, and is once it has none open', () => {
    const store = mk();
    act(() => store.setState({ fleetFrameSeen: true, sessions: [], waiting: waitingView({ items: [itemView({ id: 1, program: 'prog-a' })] }) }));
    render(<WaitingRoute store={store} />);
    expect(screen.queryByText(/the programme has no open run/)).toBeNull();
    act(() => store.setState({ runsFrameSeen: true, runs: [runRow({ id: 1, program: 'prog-a', state: 'done' })] }));
    expect(screen.getByText(/the programme has no open run/)).toBeTruthy();
  });

  it('says there is no list to wait for when this box has no coordination database', async () => {
    const store = mk();
    vi.spyOn(api, 'waiting').mockRejectedValue(new ApiError(503, { ok: false, error: 'not-configured' }));
    render(<WaitingRoute store={store} />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/no coordination database/);
    expect(screen.queryByText(/first update/i)).toBeNull();
  });

  it('keeps waiting when the read fails for any other reason', async () => {
    const store = mk();
    const read = vi.spyOn(api, 'waiting').mockRejectedValue(new TypeError('offline'));
    render(<WaitingRoute store={store} />);
    await waitFor(() => expect(read).toHaveBeenCalled());
    expect(screen.getByRole('status').textContent).toMatch(/first update/i);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('opens an item at its own path and a question at its session', () => {
    const store = mk();
    act(() => store.setState({
      fleetFrameSeen: true, sessions: [fleetSession({ id: 'project-a-ask', bucket: 'attention', title: 'A question' })],
      waiting: waitingView({ items: [itemView({ id: 4, title: 'Pick one' })] }),
    }));
    render(<WaitingRoute store={store} />);
    fireEvent.click(screen.getByRole('button', { name: /Pick one/ }));
    expect(location.pathname).toBe('/waiting/4');
    fireEvent.click(screen.getByRole('button', { name: /A question/ }));
    expect(location.pathname).toBe('/s/project-a-ask');
  });
});

describe('calls made for you on the route (D-8126)', () => {
  const call = { id: 7, program: 'prog-a', runId: null, madeBy: 'coord', class: 'big' as const, question: 'Which store?', options: ['sql', 'files'],
    chosen: 'sql', why: 'it is already there', reversible: true, wakeOn: null, at: NOW - 5 * MIN, seenAt: null, overturnedAt: null, overturnNote: null };

  it('Seen posts the operator\'s Seen door for that call, with no body', async () => {
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ ok: true, call: { ...call, seenAt: NOW } }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    const store = mk();
    act(() => store.setState({ fleetFrameSeen: true, sessions: [], waiting: waitingView({ items: [itemView({ id: 1, program: 'prog-a' })], calls: [call] }) }));
    render(<WaitingRoute store={store} />);
    fireEvent.click(screen.getByRole('button', { name: 'Seen' }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/api/calls/7/seen'))).toBe(true));
    const [, init] = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/api/calls/7/seen')) as unknown as [string, RequestInit];
    expect(init.method).toBe('POST');
  });

  it('Overturn… sends the one correction door\'s body, rowKind call', async () => {
    const correct = vi.spyOn(api, 'correctDigest').mockResolvedValue({ ok: true, mailId: 1, deliveryId: 2 } as never);
    const store = mk();
    act(() => store.setState({ fleetFrameSeen: true, sessions: [], waiting: waitingView({ items: [itemView({ id: 1, program: 'prog-a' })], calls: [call] }) }));
    render(<WaitingRoute store={store} />);
    fireEvent.click(screen.getByRole('button', { name: 'Overturn…' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'What should it have decided?' }), { target: { value: 'use files' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(correct).toHaveBeenCalledWith({ rowKind: 'call', id: 7, text: 'use files' }));
  });
});

describe('a call named in the URL (D-8808, D-8809)', () => {
  const call = { id: 7, program: 'prog-a', runId: null, madeBy: 'coord', class: 'big' as const, question: 'Which store?', options: ['sql', 'files'],
    chosen: 'sql', why: 'it is already there', reversible: true, wakeOn: null, at: NOW - 5 * MIN, seenAt: null, overturnedAt: null, overturnNote: null };
  const view = () => waitingView({ items: [itemView({ id: 1, program: 'prog-a' })], calls: [{ ...call, id: 6 }, call] });

  it('a cold start at /waiting?call=7 opens the group and marks the call', () => {
    history.replaceState(null, '', callPath(7));
    const store = mk();
    act(() => store.setState({ fleetFrameSeen: true, sessions: [], waiting: view() }));
    render(<WaitingRoute store={store} />);
    const li = document.querySelector('li[data-call="7"]')!;
    expect(li.getAttribute('aria-current')).toBe('true');
    expect(li.closest('details')!.hasAttribute('open')).toBe(true);
    expect(document.querySelector('li[data-call="6"]')!.hasAttribute('aria-current')).toBe(false);
  });

  it('the live list with the device\'s session rows says gone for a call no longer on it, never "not saved on this device" (review 3217 F2)', () => {
    history.replaceState(null, '', callPath(99));
    const store = mk();
    // The waiting frame first, the fleet frame after: the view is live, the rows are the device's (`saved-rows`).
    act(() => store.setState({ waiting: view(), sessions: [fleetSession({ id: 'project-a-ask', bucket: 'attention', title: 'A question' })] }));
    render(<WaitingRoute store={store} />);
    expect(screen.getAllByRole('status').map((n) => n.textContent)).toContain(SAVED_ROWS_WORD);
    expect(document.querySelector('[data-call-target="gone"]')).not.toBeNull();
    expect(document.querySelector('[data-call-target="unheard"]')).toBeNull();
  });

  it('the device\'s saved list says "not in the list saved on this device" for a call it holds in neither list, never gone (review 3222 F1)', () => {
    history.replaceState(null, '', callPath(99));
    vi.spyOn(api, 'waiting').mockReturnValue(new Promise(() => {}));
    const store = mk();
    // No live view heard; the device's saved copy of the list and its rows (`saved-list`).
    act(() => store.setState({ waiting: null, waitingSaved: { savedAt: NOW - MIN, view: view() }, sessions: [fleetSession({ id: 'project-a-ask', bucket: 'attention', title: 'A question' })] }));
    render(<WaitingRoute store={store} />);
    expect(document.querySelector('[data-call-target="unheard"]')).not.toBeNull();
    expect(document.querySelector('[data-call-target="gone"]')).toBeNull();
  });

  it('a view that arrives after the mount still opens and marks the call', () => {
    history.replaceState(null, '', callPath(7));
    const store = mk();
    act(() => store.setState({ fleetFrameSeen: true, sessions: [], waiting: null }));
    render(<WaitingRoute store={store} />);
    act(() => store.setState({ waiting: view() }));
    const li = document.querySelector('li[data-call="7"]')!;
    expect(li.getAttribute('aria-current')).toBe('true');
    expect(li.closest('details')!.hasAttribute('open')).toBe(true);
  });
});

describe('the routes\' own paths', () => {
  // D-8808, D-8809: a call is a place in the list, so its address is a query on the list's route.
  it('a call\'s path is the list\'s path with ?call=, on the waiting route, and reads back', () => {
    expect(callPath(7)).toBe('/waiting?call=7');
    expect(matchRoute(callPath(7).split('?')[0]!)?.route.id).toBe('waiting');
    expect(callParamOf(callPath(7).slice(callPath(7).indexOf('?')))).toBe(7);
    expect(callParamOf('?call=7&programme=prog-a')).toBe(7);
  });
  it('callParamOf refuses anything but a canonical positive safe integer', () => {
    for (const bad of ['?call=0', '?call=07', '?call=-1', '?call=abc', '', '?programme=x', `?call=${Number.MAX_SAFE_INTEGER + 1}`]) {
      expect(callParamOf(bad), bad).toBeNull();
    }
    expect(callParamOf(`?call=${Number.MAX_SAFE_INTEGER}`)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('itemPath and the list\'s path are the route table\'s, and each is on its own route', () => {
    expect(matchRoute(itemPath(12))?.route.id).toBe('item');
    expect(matchRoute(itemPath(12))?.param).toBe('12');
    const row = ROUTES.find((r) => r.id === 'waiting')!;
    expect(matchRoute(row.path!)?.route.id).toBe('waiting');
    expect(itemPath(1).startsWith(`${row.path}/`)).toBe(true);
  });

  // The map and report items read their migration (D-8186, D-8737's handover): the page hands `ItemView` the body.
  const migrationView = (over: Partial<MigrationView> = {}): MigrationView => ({
    ok: true, id: 3, team: 'AAA', state: 'proposed' as MigrationView['state'], counts: { created: 1, moved: 2, closed: 0, left: 0, skipped: 0 },
    entries: [{ issue: '00000000-0000-4000-8000-000000000001', identifier: 'AAA-1', class: 'leaf' }],
    structure: [{ programme: 'prog-a', title: 'Programme A', backlog: false, declared: true, epics: [{ key: 'e-1', title: 'First epic', checkpoints: [] }] }],
    report: null, ...over,
  });

  it('a map item reads its migration and draws the body, with its controls', async () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 21, action: { verb: 'linear-map', migrationId: 3 } })] }) }));
    const read = vi.spyOn(api, 'migration').mockResolvedValue(migrationView());
    render(<ItemRoute id={21} store={store} />);
    await waitFor(() => expect(document.querySelector('[data-migration-structure]')).not.toBeNull());
    expect(read).toHaveBeenCalledWith(3);
    expect(document.querySelector('[data-migration-counts]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
  });

  it('a report item draws the report\'s lists', async () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 22, action: { verb: 'linear-report', migrationId: 4 } })] }) }));
    vi.spyOn(api, 'migration').mockResolvedValue(migrationView({ id: 4, report: { skipped: ['AAA-5'], waiting: [], movedSince: [], milestonesLeft: [] } }));
    render(<ItemRoute id={22} store={store} />);
    await waitFor(() => expect(document.querySelector('[data-report-list="skipped"]')).not.toBeNull());
  });

  it('a failed read draws no body and no alert: the item keeps its why, how and controls, with a quiet note', async () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 23, why: 'A team awaits its map.', action: { verb: 'linear-map', migrationId: 3 } })] }) }));
    const read = vi.spyOn(api, 'migration').mockRejectedValue(new ApiError(404, { ok: false, error: 'not-found' }));
    render(<ItemRoute id={23} store={store} />);
    await screen.findByText(MIGRATION_BODY_TEXT.unread);
    expect(read).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-migration-counts]')).toBeNull();
    expect(screen.getByText('A team awaits its map.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('an answer that is not a migration (no counts or entries) is a failed read, never a crash', async () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 26, action: { verb: 'linear-map', migrationId: 3 } })] }) }));
    vi.spyOn(api, 'migration').mockResolvedValue({} as never);
    render(<ItemRoute id={26} store={store} />);
    await screen.findByText(MIGRATION_BODY_TEXT.unread);
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
  });

  // Put back on a settled report only while its migration reads `applied` or `failed` (D-9492, D-9518, P13).
  const settledReport = (id: number, over: Record<string, unknown> = {}) => itemView({ id, state: 'done', action: { verb: 'linear-report', migrationId: 4 }, ...over });
  const showReport = async (item: ReturnType<typeof itemView>, read: Promise<MigrationView>, settle: () => Promise<void>) => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [item] }) }));
    vi.spyOn(api, 'migration').mockReturnValue(read);
    render(<ItemRoute id={item.id} store={store} />);
    await settle();
  };

  it('a settled report whose migration reads applied draws Put back and not Done', async () => {
    await showReport(settledReport(31), Promise.resolve(migrationView({ id: 4, state: 'applied' as MigrationView['state'] })),
      async () => { await screen.findByRole('button', { name: 'Put back' }); });
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
  });

  it('a settled report whose migration reads put-back draws no Put back', async () => {
    await showReport(settledReport(32), Promise.resolve(migrationView({ id: 4, state: 'put-back' as MigrationView['state'] })),
      async () => { await waitFor(() => expect(document.querySelector('[data-migration-counts]')).not.toBeNull()); });
    expect(screen.queryByRole('button', { name: 'Put back' })).toBeNull();
  });

  it('a settled report whose migration reads failed draws Put back and not Done (D-9518)', async () => {
    // A read that SUCCEEDS and answers state `failed` (the cutover failed): not the refused read of the next case.
    await showReport(settledReport(36), Promise.resolve(migrationView({ id: 4, state: 'failed' as MigrationView['state'] })),
      async () => { await screen.findByRole('button', { name: 'Put back' }); });
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
  });

  it('a settled report whose migration read is refused draws no Put back', async () => {
    await showReport(settledReport(33), Promise.reject(new ApiError(404, { ok: false, error: 'not-found' })),
      async () => { await screen.findByText(MIGRATION_BODY_TEXT.unread); });
    expect(screen.queryByRole('button', { name: 'Put back' })).toBeNull();
  });

  it('a settled report whose migration read is still pending draws no Put back', async () => {
    await showReport(settledReport(34), new Promise<MigrationView>(() => undefined), async () => { await Promise.resolve(); });
    expect(screen.getAllByText('Switch the setting on').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Put back' })).toBeNull();
  });

  it('an open report whose migration read is refused still draws Put back and Done', async () => {
    await showReport(itemView({ id: 35, action: { verb: 'linear-report', migrationId: 4 } }), Promise.reject(new ApiError(404, { ok: false, error: 'not-found' })),
      async () => { await screen.findByText(MIGRATION_BODY_TEXT.unread); });
    expect(screen.getByRole('button', { name: 'Put back' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
  });

  it('an item of another kind reads no migration', () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 24 }), itemView({ id: 25, action: { verb: 'linear-drift', bindingId: 8 } })] }) }));
    const read = vi.spyOn(api, 'migration');
    const view = render(<ItemRoute id={24} store={store} />);
    view.unmount();
    render(<ItemRoute id={25} store={store} />);
    expect(read).not.toHaveBeenCalled();
  });

  it('ItemRouteAt opens the item its parameter names, and says so for one that names none', () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 12, title: 'Twelve' })] }) }));
    const view = render(<ItemRouteAt param="12" store={store} />);
    expect(screen.getByRole('heading', { name: 'Twelve' })).toBeTruthy();
    view.unmount();
    render(<ItemRouteAt param="99999999999999999999" store={store} />);
    expect(screen.getByText('That item is not on the list any more.')).toBeTruthy();
  });

  it('ItemRouteAt keys the item by its id, so a typed answer does not follow the operator to the next item', () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [
      itemView({ id: 1, kind: 'value', title: 'One' }), itemView({ id: 2, kind: 'value', title: 'Two' }),
    ] }) }));
    const view = render(<ItemRouteAt param="1" store={store} />);
    fireEvent.change(screen.getByRole('textbox', { name: /your value/i }), { target: { value: 'typed on one' } });
    view.rerender(<ItemRouteAt param="2" store={store} />);
    expect((screen.getByRole('textbox', { name: /your value/i }) as HTMLInputElement).value).toBe('');
  });
});

describe('moving between items (plan PL9; spec §2 "Moving between items", D23)', () => {
  // prog-b holds the blocking item, so it sorts first: the combined list draws 3, 2, then 4, 1.
  const ITEMS = [
    itemView({ id: 1, program: 'prog-a', neededBy: 'later', title: 'One' }),
    itemView({ id: 2, program: 'prog-b', neededBy: 'soon', title: 'Two' }),
    itemView({ id: 3, program: 'prog-b', neededBy: 'blocking', title: 'Three' }),
    itemView({ id: 4, program: 'prog-a', neededBy: 'soon', title: 'Four' }),
  ];
  const rig = () => {
    const store = mk();
    act(() => store.setState({ fleetFrameSeen: true, sessions: [], waiting: waitingView({ items: ITEMS, cleared: [itemView({ id: 9, state: 'done', title: 'Nine' })] }) }));
    return store;
  };
  /** Open item `id` at `url`, as a reload or a shared link would. */
  const openAt = (url: string, id: number) => {
    history.replaceState(null, '', url);
    render(<ItemRouteAt param={String(id)} store={rig()} />);
    return screen.getByRole('navigation', { name: 'Between items' });
  };
  const here = (): string => location.pathname + location.search;

  /** The item route as the app's ladder mounts it, following the router: the path's id is the route's parameter. With the
   *  column beside it, as the frame's nav slot draws it on a desk. */
  function Routed({ store, column = false }: { store: ReturnType<typeof mk>; column?: boolean }) {
    const { path } = useLocation();
    const id = /^\/waiting\/(\d+)$/.exec(path)?.[1] ?? null;
    if (id === null) return <p>at {path}</p>;
    return (
      <>
        {column && <ItemListColumn param={id} store={store} fleet={<section aria-label="Fleet stand-in" />} />}
        <ItemRouteAt param={id} store={store} />
      </>
    );
  }
  const routedAt = (url: string, store = rig(), column = false) => {
    history.replaceState(null, '', url);
    render(<Routed store={store} column={column} />);
    return store;
  };
  const strip = () => screen.getByRole('navigation', { name: 'Between items' });

  it('previous and next follow the list it was opened from: the combined list, and Previous steps back from the item reached', () => {
    routedAt('/waiting/2');
    expect(within(strip()).getByText('2 of 4')).toBeTruthy();
    fireEvent.click(within(strip()).getByRole('button', { name: 'Next item' }));
    expect(here()).toBe('/waiting/4');
    expect(within(strip()).getByText('3 of 4')).toBeTruthy();
    fireEvent.click(within(strip()).getByRole('button', { name: 'Previous item' }));
    expect(here()).toBe('/waiting/2');
    fireEvent.click(within(strip()).getByRole('button', { name: 'Back to Waiting on you' }));
    expect(here()).toBe('/waiting');
  });

  it('each step is a history entry: Back returns to the item it came from, with its own place', async () => {
    routedAt('/waiting/2');
    fireEvent.click(within(strip()).getByRole('button', { name: 'Next item' }));
    expect(here()).toBe('/waiting/4');
    act(() => { history.back(); });
    await waitFor(() => expect(here()).toBe('/waiting/2'));
    await waitFor(() => expect(within(strip()).getByText('2 of 4')).toBeTruthy());
    expect(screen.getByRole('heading', { name: 'Two' })).toBeTruthy();
  });

  // ONE WAITING ON YOU PAGE (desktop-polish PL11, D-7986; spec §2, D29): the programme view no longer draws a list of its own,
  // so a link an older page wrote, naming that view, opens on the combined list filtered to the programme.
  it('an old from=programme link opens the filtered list', () => {
    const nav = openAt(`/waiting/4?from=${encodeURIComponent('programme:prog-a')}`, 4);
    expect(within(nav).getByText('1 of 2')).toBeTruthy();
    fireEvent.click(within(nav).getByRole('button', { name: 'Next item' }));
    expect(location.pathname).toBe('/waiting/1');
    expect(new URLSearchParams(location.search).get('from')).toBe('waiting:prog-a');
    fireEvent.click(within(nav).getByRole('button', { name: 'Back to Waiting on you' }));
    expect(here()).toBe('/waiting?programme=prog-a');
  });

  // REVIEW 1537 F2 (keeping review 1402's F3, as ruled in fix round 1): an item opened from its programme's Goals page steps along
  // that programme's filtered list, and its way back and its Dismiss return to the Goals page, never to a list the operator did
  // not open. The way back is named by the programme (no runs frame here, so by its slug).
  it("an item opened from its programme's Goals page steps along that programme's list and goes back to the Goals page", () => {
    routedAt(`/waiting/4?from=${encodeURIComponent('goals:prog-a')}`);
    expect(within(strip()).getByText('1 of 2')).toBeTruthy();
    fireEvent.click(within(strip()).getByRole('button', { name: 'Next item' }));
    expect(location.pathname).toBe('/waiting/1');
    expect(new URLSearchParams(location.search).get('from')).toBe('goals:prog-a');
    expect(within(strip()).getByText('2 of 2')).toBeTruthy();
    expect((within(strip()).getByRole('button', { name: 'Next item' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(strip()).getByRole('button', { name: 'Previous item' }));
    expect(location.pathname).toBe('/waiting/4');
    expect(new URLSearchParams(location.search).get('from')).toBe('goals:prog-a');
    expect(within(strip()).queryByRole('button', { name: 'Back to Waiting on you' })).toBeNull();
    fireEvent.click(within(strip()).getByRole('button', { name: 'Back to prog-a' }));
    expect(here()).toBe('/programmes/prog-a');
  });

  it("an item opened from Goals that the list does not hold (a modification's item, cleared) goes back to the Goals page", () => {
    const store = mk();
    act(() => store.setState({ fleetFrameSeen: true, sessions: [], waiting: waitingView({
      items: ITEMS.filter((i) => i.program === 'prog-b'), cleared: [itemView({ id: 9, program: 'prog-a', state: 'done', title: 'Nine' })],
    }) }));
    history.replaceState(null, '', `/waiting/9?from=${encodeURIComponent('goals:prog-a')}`);
    render(<ItemRouteAt param="9" store={store} />);
    fireEvent.click(within(strip()).getByRole('button', { name: 'Back to prog-a' }));
    expect(here()).toBe('/programmes/prog-a');
  });

  it("Dismiss on an item opened from Goals returns to the Goals page", async () => {
    const store = mk();
    act(() => store.setState({ fleetFrameSeen: true, sessions: [], runsFrameSeen: true, runs: [],
      waiting: waitingView({ items: ITEMS }) }));
    vi.spyOn(api, 'dismissItem').mockResolvedValue({ ok: true, item: itemView({ id: 4, state: 'dismissed' }) });
    vi.spyOn(api, 'waiting').mockResolvedValue({ ok: true, waiting: waitingView() });
    history.replaceState(null, '', `/waiting/4?from=${encodeURIComponent('goals:prog-a')}`);
    render(<ItemRouteAt param="4" store={store} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(here()).toBe('/programmes/prog-a'));
  });

  /** The two arms of the ladder as the app mounts them, following the router: the list at `/waiting`, an item under it. */
  function Ladder({ store }: { store: ReturnType<typeof mk> }) {
    const { path } = useLocation();
    const id = /^\/waiting\/(\d+)$/.exec(path)?.[1] ?? null;
    if (path === '/waiting') return <WaitingRoute store={store} />;
    return id === null ? <p>at {path}</p> : <ItemRouteAt param={id} store={store} />;
  }

  it('an item opened from a filtered list steps along it and goes back to it', () => {
    history.replaceState(null, '', '/waiting?programme=prog-b');
    render(<Ladder store={rig()} />);
    expect(screen.queryByRole('button', { name: /Four/ })).toBeNull(); // prog-a's: not on the filtered list
    fireEvent.click(screen.getByRole('button', { name: /Three/ }));
    expect(here()).toBe(`/waiting/3?from=${encodeURIComponent('waiting:prog-b')}`);
    expect(within(strip()).getByText('1 of 2')).toBeTruthy();
    fireEvent.click(within(strip()).getByRole('button', { name: 'Next item' }));
    expect(location.pathname).toBe('/waiting/2');
    expect(within(strip()).getByText('2 of 2')).toBeTruthy();
    expect((within(strip()).getByRole('button', { name: 'Next item' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(strip()).getByRole('button', { name: 'Back to Waiting on you' }));
    expect(here()).toBe('/waiting?programme=prog-b');
    expect(within(screen.getByRole('navigation', { name: 'Programmes' })).getByRole('button', { name: /prog-b/ })
      .getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: /Four/ })).toBeNull();
    // Clearing the filter shows every programme.
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Programmes' })).getByRole('button', { name: /All programmes/ }));
    expect(here()).toBe('/waiting');
    expect(screen.getByRole('button', { name: /Four/ })).toBeTruthy();
  });

  it('previous and next follow the list it was opened from: the side rail\'s filter to one programme', () => {
    const nav = openAt(`/waiting/3?from=${encodeURIComponent('waiting:prog-b')}`, 3);
    expect(within(nav).getByText('1 of 2')).toBeTruthy();
    fireEvent.click(within(nav).getByRole('button', { name: 'Next item' }));
    expect(location.pathname).toBe('/waiting/2');
    expect(new URLSearchParams(location.search).get('from')).toBe('waiting:prog-b');
    fireEvent.click(within(nav).getByRole('button', { name: 'Back to Waiting on you' }));
    expect(location.pathname).toBe('/waiting');
    expect(new URLSearchParams(location.search).get('programme')).toBe('prog-b');
  });

  it('the first item has no previous and the last no next', () => {
    const first = openAt('/waiting/3', 3);
    expect((within(first).getByRole('button', { name: 'Previous item' }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(first).getByRole('button', { name: 'Next item' }) as HTMLButtonElement).disabled).toBe(false);
    cleanup();
    const last = openAt('/waiting/1', 1);
    expect((within(last).getByRole('button', { name: 'Next item' }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(last).getByText('4 of 4')).toBeTruthy();
  });

  it.each(['programme:prog-a', 'programme:../x', 'nonsense'])('an unknown or stale from (%s) falls back to the combined list', (from) => {
    const nav = openAt(`/waiting/2?from=${encodeURIComponent(from)}`, 2);
    expect(within(nav).getByText('2 of 4')).toBeTruthy();
    fireEvent.click(within(nav).getByRole('button', { name: 'Back to Waiting on you' }));
    expect(here()).toBe('/waiting');
  });

  it('the way back is a labelled control at every width, never the chevron the desk shell hides', () => {
    const nav = openAt('/waiting/2', 2);
    const back = within(nav).getByRole('button', { name: 'Back to Waiting on you' });
    expect(back.textContent).toContain('Waiting on you');
    expect(back.classList.contains('back-btn')).toBe(false); // shell.css hides `.shell-detail .back-btn` at 900 and up
  });

  it('an item no list holds (recently cleared) keeps its way back, with no position and no steps', () => {
    const nav = openAt('/waiting/9', 9);
    expect(within(nav).getByRole('button', { name: 'Back to Waiting on you' })).toBeTruthy();
    expect(within(nav).queryByText(/ of /)).toBeNull();
    expect(within(nav).queryByRole('button', { name: 'Next item' })).toBeNull();
  });

  it('an item that is gone keeps its way back too', () => {
    history.replaceState(null, '', '/waiting/77');
    render(<ItemRouteAt param="77" store={rig()} />);
    expect(screen.getByText('That item is not on the list any more.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Waiting on you' }));
    expect(here()).toBe('/waiting');
  });

  it('an item that is gone goes back to the combined list when its from names a programme no list holds', () => {
    history.replaceState(null, '', `/waiting/77?from=${encodeURIComponent('programme:zzz')}`);
    render(<ItemRouteAt param="77" store={rig()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back to Waiting on you' }));
    expect(here()).toBe('/waiting');
  });

  it('a programme whose items are all cleared has nothing to filter to: the way back from its cleared item is the combined list', () => {
    const store = mk();
    act(() => store.setState({ fleetFrameSeen: true, sessions: [], waiting: waitingView({
      items: ITEMS.filter((i) => i.program === 'prog-b'), cleared: [itemView({ id: 9, program: 'prog-a', state: 'done', title: 'Nine' })],
    }) }));
    history.replaceState(null, '', `/waiting/9?from=${encodeURIComponent('waiting:prog-a')}`);
    render(<ItemRouteAt param="9" store={store} />);
    fireEvent.click(within(strip()).getByRole('button', { name: 'Back to Waiting on you' }));
    expect(here()).toBe('/waiting');
  });

  /** The column the frame draws beside the item on a desk (`ItemListColumn`), at `url`, with a stand-in for the fleet column. */
  const columnAt = (url: string, id: number) => {
    history.replaceState(null, '', url);
    render(<ItemListColumn param={String(id)} store={rig()} fleet={<section aria-label="Fleet stand-in" />} />);
  };

  it('on a desk the list stays beside the item: the list it was opened from, the open item marked, in place of the fleet', () => {
    columnAt(`/waiting/2?from=${encodeURIComponent('waiting:prog-b')}`, 2);
    expect(screen.queryByRole('region', { name: 'Fleet stand-in' })).toBeNull();
    const beside = screen.getByRole('complementary', { name: 'The list beside this item' });
    const rows = within(beside).getAllByRole('button').filter((b) => b.hasAttribute('data-item'));
    expect(rows.map((r) => r.getAttribute('data-item'))).toEqual(['3', '2']); // prog-b's share, in the list's order
    expect(rows.find((r) => r.getAttribute('aria-current') === 'page')?.getAttribute('data-item')).toBe('2');
    fireEvent.click(rows[0]!);
    expect(location.pathname).toBe('/waiting/3');
    expect(new URLSearchParams(location.search).get('from')).toBe('waiting:prog-b');
  });

  it('the combined list beside an item is every programme\'s share, in the combined order', () => {
    columnAt('/waiting/4', 4);
    const beside = screen.getByRole('complementary', { name: 'The list beside this item' });
    expect(within(beside).getAllByRole('button').filter((b) => b.hasAttribute('data-item')).map((r) => r.getAttribute('data-item')))
      .toEqual(['3', '2', '4', '1']);
  });

  it('the list beside an item draws a waiting review cap with its Lift cap control, as the /waiting list does', () => {
    const store = rig();
    act(() => store.setState({ runsFrameSeen: true, runs: [runFixture(12, 'coord', 'w-12', { reviewCap: { rounds: 3, cap: 3, askedAt: NOW - MIN, liftedAt: null, granted: 0, askHandledAt: null, coordLift: null } })] }));
    history.replaceState(null, '', '/waiting/4');
    render(<ItemListColumn param="4" store={store} fleet={<section aria-label="Fleet stand-in" />} />);
    const beside = screen.getByRole('complementary', { name: 'The list beside this item' });
    const row = beside.querySelector<HTMLElement>('[data-run="12"]')!;
    expect(row.textContent).toMatch(/Review cap/);
    expect(within(row.closest('li')!).getByRole('button', { name: 'Lift cap' })).toBeTruthy();
  });

  it('the list beside an item acts on nothing while the fleet rows are not heard: its controls are drawn disabled', () => {
    const store = rig();
    act(() => store.setState({ fleetFrameSeen: false, runsFrameSeen: true, runs: [runFixture(12, 'coord', 'w-12', { reviewCap: { rounds: 3, cap: 3, askedAt: NOW - MIN, liftedAt: null, granted: 0, askHandledAt: null, coordLift: null } })] }));
    history.replaceState(null, '', '/waiting/4');
    render(<ItemListColumn param="4" store={store} fleet={<section aria-label="Fleet stand-in" />} />);
    const beside = screen.getByRole('complementary', { name: 'The list beside this item' });
    const lift = within(beside.querySelector<HTMLElement>('[data-run="12"]')!.closest('li')!).getByRole('button', { name: 'Lift cap' });
    expect(lift.hasAttribute('disabled') || lift.getAttribute('aria-disabled') === 'true').toBe(true);
  });

  it('an item the list does not hold (recently cleared, gone) keeps the list it was opened from beside it, nothing marked', () => {
    columnAt(`/waiting/9?from=${encodeURIComponent('programme:prog-a')}`, 9);
    const beside = screen.getByRole('complementary', { name: 'The list beside this item' });
    expect(within(beside).getAllByRole('button').filter((b) => b.hasAttribute('data-item')).map((r) => r.getAttribute('data-item')))
      .toEqual(['4', '1']);
    expect(within(beside).queryAllByRole('button').some((b) => b.hasAttribute('aria-current'))).toBe(false);
    expect(screen.queryByRole('region', { name: 'Fleet stand-in' })).toBeNull();
  });

  it('before the list is heard, the column is the fleet', () => {
    history.replaceState(null, '', '/waiting/2');
    render(<ItemListColumn param="2" store={mk()} fleet={<section aria-label="Fleet stand-in" />} />);
    expect(screen.getByRole('region', { name: 'Fleet stand-in' })).toBeTruthy();
  });

  it('the item page itself draws no second list: the strip and the item only', () => {
    openAt('/waiting/2', 2);
    expect(screen.queryByRole('complementary', { name: 'The list beside this item' })).toBeNull();
  });

  it('the combined list opens an item with its side rail\'s filter in the link, and keeps the filter in its own URL', () => {
    history.replaceState(null, '', '/waiting');
    render(<WaitingRoute store={rig()} />);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Programmes' })).getByRole('button', { name: /prog-a/ }));
    expect(here()).toBe('/waiting?programme=prog-a');
    fireEvent.click(screen.getByRole('button', { name: /Four/ }));
    expect(location.pathname).toBe('/waiting/4');
    expect(new URLSearchParams(location.search).get('from')).toBe('waiting:prog-a');
  });

  it('the filter is the URL\'s alone: a door tap to the bare list shows every programme', () => {
    history.replaceState(null, '', '/waiting?programme=prog-a');
    render(<WaitingRoute store={rig()} />);
    expect(screen.queryByRole('button', { name: /Two/ })).toBeNull();
    act(() => navigate('/waiting'));
    expect(screen.getByRole('button', { name: /Two/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Four/ })).toBeTruthy();
    expect(within(screen.getByRole('navigation', { name: 'Programmes' })).getByRole('button', { name: /All programmes/ })
      .getAttribute('aria-pressed')).toBe('true');
  });

  it('the combined list reads its filter back from its URL, as the way back leaves it', () => {
    history.replaceState(null, '', '/waiting?programme=prog-b');
    render(<WaitingRoute store={rig()} />);
    expect(screen.queryByRole('button', { name: /Four/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Two/ })).toBeTruthy();
  });
});

describe('the walk keeps its place while the operator stays on one item (fix round 1, departure pl9-walk-keeps-its-place)', () => {
  const soon = (id: number, over: Parameters<typeof itemView>[0] = {}) =>
    itemView({ id, program: 'prog-a', neededBy: 'soon', title: `Item ${id}`, raisedAt: NOW - (100 - id) * MIN, ...over });
  const rigOf = (items: ReturnType<typeof itemView>[]) => {
    const store = mk();
    act(() => store.setState({ fleetFrameSeen: true, sessions: [], waiting: waitingView({ items }) }));
    return store;
  };
  function Routed({ store }: { store: ReturnType<typeof mk> }) {
    const { path } = useLocation();
    const id = /^\/waiting\/(\d+)$/.exec(path)?.[1] ?? null;
    if (id === null) return <p>at {path}</p>;
    return (
      <>
        <ItemListColumn param={id} store={store} fleet={<section aria-label="Fleet stand-in" />} />
        <ItemRouteAt param={id} store={store} />
      </>
    );
  }
  const open = (store: ReturnType<typeof mk>, url: string) => { history.replaceState(null, '', url); render(<Routed store={store} />); };
  const strip = () => screen.getByRole('navigation', { name: 'Between items' });
  const step = (name: 'Next item' | 'Previous item') => fireEvent.click(within(strip()).getByRole('button', { name }));
  /** The coordinator's change pushed while the operator stays on the page: the store's list replaced. */
  const push = (store: ReturnType<typeof mk>, items: ReturnType<typeof itemView>[], cleared: ReturnType<typeof itemView>[] = []) =>
    act(() => store.setState({ waiting: waitingView({ items, cleared }) }));

  it('open 11 of 10, 11, 12, tick it, and Next still goes to 12, the item that was next', () => {
    const store = rigOf([soon(10), soon(11), soon(12)]);
    open(store, '/waiting/11');
    expect(within(strip()).getByText('2 of 3')).toBeTruthy();
    push(store, [soon(10), soon(11, { state: 'checking' }), soon(12)]); // the live order is now 10, 12, 11
    expect(within(strip()).getByText('2 of 3')).toBeTruthy();
    expect((within(strip()).getByRole('button', { name: 'Next item' }) as HTMLButtonElement).disabled).toBe(false);
    step('Next item');
    expect(location.pathname).toBe('/waiting/12');
    // Landed: the steps are the live order's again (10, 12, 11).
    expect(within(strip()).getByText('2 of 3')).toBeTruthy();
    step('Next item');
    expect(location.pathname).toBe('/waiting/11');
  });

  it('with a later-needed 13 present, Next from the ticked 11 still goes to 12, never past it', () => {
    const store = rigOf([soon(10), soon(11), soon(12), soon(13, { neededBy: 'later' })]);
    open(store, '/waiting/11');
    push(store, [soon(10), soon(11, { state: 'checking' }), soon(12), soon(13, { neededBy: 'later' })]);
    step('Next item');
    expect(location.pathname).toBe('/waiting/12');
  });

  it('a blocking item ticked at the head of its group keeps its place: no Previous, and Next is the item that was next', () => {
    // prog-b holds the blocking 20, so it is drawn first: 20, 21, then prog-a's 22. Ticked, 20 blocks nothing, and the groups
    // go by slug: 22, then 20, 21.
    const items = [soon(20, { program: 'prog-b', neededBy: 'blocking' }), soon(21, { program: 'prog-b' }), soon(22)];
    const store = rigOf(items);
    open(store, '/waiting/20');
    expect(within(strip()).getByText('1 of 3')).toBeTruthy();
    push(store, [soon(20, { program: 'prog-b', neededBy: 'blocking', state: 'checking' }), soon(21, { program: 'prog-b' }), soon(22)]);
    expect(within(strip()).getByText('1 of 3')).toBeTruthy();
    expect((within(strip()).getByRole('button', { name: 'Previous item' }) as HTMLButtonElement).disabled).toBe(true);
    step('Next item');
    expect(location.pathname).toBe('/waiting/21');
  });

  it('the open item confirmed while it is shown: the list stays beside it, Previous and Next stay, and the strip says so', () => {
    const store = rigOf([soon(10), soon(11), soon(12)]);
    open(store, '/waiting/11');
    push(store, [soon(10), soon(12)], [soon(11, { state: 'done', closedAt: NOW })]);
    expect(screen.getByRole('complementary', { name: 'The list beside this item' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Fleet stand-in' })).toBeNull();
    expect(within(strip()).getByText('2 of 3')).toBeTruthy();
    expect(within(strip()).getByText('This item is not on the list now.')).toBeTruthy();
    step('Previous item');
    expect(location.pathname).toBe('/waiting/10');
  });

  it('after Previous or Next, focus is on the same control, or on the other one when the end of the list disables it', () => {
    const store = rigOf([soon(10), soon(11), soon(12)]);
    open(store, '/waiting/10');
    // The click does not move the focus (a test event, as Safari and Firefox on a Mac leave a clicked button unfocused), so the
    // focus on Next after the step is the restore's alone (follow-up A-6: this assertion goes red with the restore deleted).
    expect(document.activeElement).toBe(document.body);
    step('Next item');
    expect(location.pathname).toBe('/waiting/11');
    expect(document.activeElement).toBe(within(strip()).getByRole('button', { name: 'Next item' }));
    step('Next item');
    expect(location.pathname).toBe('/waiting/12');
    expect((within(strip()).getByRole('button', { name: 'Next item' }) as HTMLButtonElement).disabled).toBe(true);
    expect(document.activeElement).toBe(within(strip()).getByRole('button', { name: 'Previous item' }));
  });

  it('at the start of the list, Previous hands the focus to Next (follow-up A-6)', () => {
    const store = rigOf([soon(10), soon(11), soon(12)]);
    open(store, '/waiting/11');
    step('Previous item');
    expect(location.pathname).toBe('/waiting/10');
    expect((within(strip()).getByRole('button', { name: 'Previous item' }) as HTMLButtonElement).disabled).toBe(true);
    expect(document.activeElement).toBe(within(strip()).getByRole('button', { name: 'Next item' }));
  });

  it('a placeless visit between resets the remembered place: Back to 11 reads the live order again (follow-up F2)', async () => {
    const store = rigOf([soon(10), soon(11), soon(12), soon(13)]);
    open(store, '/waiting/11');
    expect(within(strip()).getByText('2 of 4')).toBeTruthy();
    push(store, [soon(10), soon(11), soon(13)], [soon(12, { state: 'done', closedAt: NOW })]); // the coordinator confirms 12
    step('Next item');
    expect(location.pathname).toBe('/waiting/12');
    expect(within(strip()).queryByRole('button', { name: 'Next item' })).toBeNull(); // the way back only
    act(() => { history.back(); });
    await waitFor(() => expect(location.pathname).toBe('/waiting/11'));
    await waitFor(() => expect(within(strip()).getByText('2 of 3')).toBeTruthy());
    step('Next item');
    expect(location.pathname).toBe('/waiting/13');
  });

  it('Next lands on the remembered item even after it left the list, with no skip to the live neighbour (A-5, as ruled)', () => {
    const store = rigOf([soon(10), soon(11), soon(12), soon(13)]);
    open(store, '/waiting/11');
    push(store, [soon(10), soon(11), soon(13)], [soon(12, { state: 'done', closedAt: NOW })]);
    expect(within(strip()).getByText('2 of 4')).toBeTruthy();
    step('Next item');
    expect(location.pathname).toBe('/waiting/12');
    expect(screen.getByRole('heading', { name: 'Item 12' })).toBeTruthy();
  });

  it('a step that keeps "N of M" still changes what is announced: the item\'s title rides the position (follow-up A-3)', () => {
    const store = rigOf([soon(10), soon(11), soon(12)]);
    open(store, '/waiting/11');
    const pos = within(strip()).getByRole('status');
    expect(pos.textContent).toBe('2 of 3, Item 11');
    push(store, [soon(10), soon(11, { state: 'checking' }), soon(12)]);
    step('Next item');
    expect(within(strip()).getByText('2 of 3')).toBeTruthy();
    expect(within(strip()).getByRole('status')).toBe(pos);
    expect(pos.textContent).toBe('2 of 3, Item 12');
  });

  it('the position region is drawn with no place too, empty, so the first place it holds is announced (follow-up A-3)', () => {
    const store = rigOf([soon(10)]);
    act(() => store.setState({ waiting: waitingView({ items: [soon(10)], cleared: [soon(9, { state: 'done', closedAt: NOW })] }) }));
    open(store, '/waiting/9');
    expect(within(strip()).getByRole('status').textContent).toBe('');
  });

  it('opening a programme\'s last item from its filtered list, then the coordinator confirming it, keeps the place and goes back to that filter', () => {
    const store = rigOf([soon(30, { program: 'prog-b' }), soon(31)]);
    open(store, `/waiting/31?from=${encodeURIComponent('waiting:prog-a')}`);
    expect(within(strip()).getByText('1 of 1')).toBeTruthy();
    push(store, [soon(30, { program: 'prog-b' })], [soon(31, { state: 'done', closedAt: NOW })]);
    expect(within(strip()).getByText('1 of 1')).toBeTruthy(); // the kept place
    // The filter has nothing left to show, so the list beside the item draws what that filter draws: every programme.
    const beside = screen.getByRole('complementary', { name: 'The list beside this item' });
    expect(within(beside).queryAllByRole('button').filter((b) => b.hasAttribute('data-item')).map((b) => b.getAttribute('data-item'))).toEqual(['30']);
    fireEvent.click(within(strip()).getByRole('button', { name: 'Back to Waiting on you' }));
    expect(location.pathname + location.search).toBe('/waiting?programme=prog-a');
  });

  it('the column draws the list the strip names: an item its from-list does not hold walks the combined list, before and after it leaves (follow-up F3)', () => {
    // 31 is prog-a's, opened from prog-b's view, which does not hold it: the strip walks the combined list, prog-a's 31, then
    // prog-b's 30 and 32, then prog-c's 33.
    const items = [soon(30, { program: 'prog-b' }), soon(31), soon(32, { program: 'prog-b' }), soon(33, { program: 'prog-c' })];
    const store = rigOf(items);
    open(store, `/waiting/31?from=${encodeURIComponent('programme:prog-b')}`);
    const rows = () => within(screen.getByRole('complementary', { name: 'The list beside this item' })).queryAllByRole('button')
      .filter((b) => b.hasAttribute('data-item')).map((b) => b.getAttribute('data-item'));
    expect(within(strip()).getByRole('button', { name: 'Back to Waiting on you' })).toBeTruthy();
    expect(rows()).toEqual(['31', '30', '32', '33']);
    push(store, [soon(30, { program: 'prog-b' }), soon(32, { program: 'prog-b' }), soon(33, { program: 'prog-c' })],
      [soon(31, { state: 'done', closedAt: NOW })]);
    expect(within(strip()).getByRole('button', { name: 'Back to Waiting on you' })).toBeTruthy();
    expect(rows()).toEqual(['30', '32', '33']); // the combined list still, never prog-b's view alone
  });

  // Carry C (D-7951), review 1408 F2(b): the column draws the list the strip names even when nothing else can tell it which: the
  // open item has left its programme's list and its slug is no longer known (gone from the items and the cleared trail, no run
  // and no Goals naming it), so the settled list falls back to the combined one while the strip keeps the programme's view.
  it('the open item gone and its programme no longer on the list: the strip keeps the filtered list, and the column draws what it draws', () => {
    const store = rigOf([soon(30, { program: 'prog-b' }), soon(31)]);
    open(store, `/waiting/31?from=${encodeURIComponent('waiting:prog-a')}`);
    expect(within(strip()).getByText('1 of 1')).toBeTruthy();
    push(store, [soon(30, { program: 'prog-b' })]); // 31 withdrawn: on no list, in no trail, and prog-a is named nowhere now
    expect(strip().querySelector('.wi-pos')!.textContent).toBe('1 of 1'); // the kept place
    const beside = screen.getByRole('complementary', { name: 'The list beside this item' });
    expect(within(beside).queryAllByRole('button').filter((b) => b.hasAttribute('data-item')).map((b) => b.getAttribute('data-item'))).toEqual(['30']);
    fireEvent.click(within(strip()).getByRole('button', { name: 'Back to Waiting on you' }));
    expect(location.pathname + location.search).toBe('/waiting?programme=prog-a');
  });

  // Carry C (D-7951), review 1408 F3: with the item gone and its place kept, the region says the place alone, never "2 of 3, ".
  it('the open item gone with its place kept: the position says the place alone, with no trailing comma', () => {
    const store = rigOf([soon(10), soon(11), soon(12)]);
    open(store, '/waiting/11');
    const pos = within(strip()).getByRole('status');
    expect(pos.textContent).toBe('2 of 3, Item 11');
    push(store, [soon(10), soon(12)]); // 11 withdrawn: on no list and in no trail
    expect(strip().querySelector('.wi-pos')!.textContent).toBe('2 of 3'); // the place is kept
    expect(within(strip()).getByRole('status').textContent).toBe('2 of 3');
  });

  it('the position is announced politely as it changes', () => {
    const store = rigOf([soon(10), soon(11)]);
    open(store, '/waiting/10');
    const pos = within(strip()).getByRole('status');
    expect(pos.textContent).toBe('1 of 2, Item 10');
    step('Next item');
    expect(within(strip()).getByRole('status')).toBe(pos);
    expect(pos.textContent).toBe('2 of 2, Item 11');
  });
});

// D-8194: an item opened by its id after it has left the 48-hour Recently cleared window still opens, read-only, from the server's
// read of that one item; and "item N" in an item's text links to that item where it is one: the list's own at once, any other
// once the server has said it is an item.
describe('an item by its id, and the items its text names (D-8194)', () => {
  const DAY = 24 * 60 * MIN;
  const old = itemView({ id: 40, state: 'done', title: 'Approved last week', closedAt: NOW - 5 * DAY,
    history: [{ at: NOW - 6 * DAY, act: 'raise', note: null }, { at: NOW - 5 * DAY, act: 'confirm', note: null }] });

  it('an item that left the window opens from the server\'s read, read-only', async () => {
    const store = mk();
    act(() => store.setState({ runsFrameSeen: true, runs: [runRow({ id: 1, program: 'prog-a' })], waiting: waitingView({ items: [itemView({ id: 2 })] }) }));
    const read = vi.spyOn(api, 'item').mockResolvedValue({ ok: true, item: old });
    render(<ItemRoute id={40} store={store} />);
    expect(await screen.findByRole('heading', { name: 'Approved last week' })).toBeTruthy();
    expect(read).toHaveBeenCalledWith(40);
    const panel = screen.getByRole('region', { name: 'Your move' });
    expect(panel.textContent).toContain('This item is done.');
    expect(within(panel).queryAllByRole('button')).toEqual([]);
    expect(screen.queryByText('That item is not on the list any more.')).toBeNull();
    expect(screen.getByText('#40')).toBeTruthy();
  });

  it('a number the server has no item for is still gone, and an item the list holds is never read', async () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [itemView({ id: 2, title: 'Two' })] }) }));
    const read = vi.spyOn(api, 'item').mockRejectedValue(new ApiError(404, { ok: false, error: 'unknown-item' }));
    const view = render(<ItemRoute id={77} store={store} />);
    await waitFor(() => expect(read).toHaveBeenCalledWith(77));
    expect(screen.getByText('That item is not on the list any more.')).toBeTruthy();
    view.unmount();
    read.mockClear();
    render(<ItemRoute id={2} store={store} />);
    expect(screen.getByRole('heading', { name: 'Two' })).toBeTruthy();
    expect(read).not.toHaveBeenCalled();
  });

  it('the page links "item N" to an item the list holds at once, to one the server knows once read, and leaves a stranger as text', async () => {
    const store = mk();
    act(() => store.setState({ waiting: waitingView({ items: [
      itemView({ id: 5, why: 'Needs item 6, item 40 and item 77 first.' }), itemView({ id: 6, title: 'Six' }),
    ] }) }));
    const read = vi.spyOn(api, 'item').mockImplementation(async (id: number) => {
      if (id === 40) return { ok: true, item: old };
      throw new ApiError(404, { ok: false, error: 'unknown-item' });
    });
    render(<ItemRoute id={5} store={store} />);
    const hrefs = (): (string | null)[][] => screen.queryAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')]);
    expect(hrefs()).toContainEqual(['item 6', '/waiting/6']);
    await waitFor(() => expect(hrefs()).toContainEqual(['item 40', '/waiting/40']));
    expect(hrefs().map((h) => h[0])).not.toContain('item 77');
    expect(read.mock.calls.map((c) => c[0]).sort()).toEqual([40, 77]);
  });

  it('a card on the list links the items its text names', async () => {
    const store = mk();
    act(() => store.setState({ fleetFrameSeen: true, sessions: [], waiting: waitingView({ items: [
      itemView({ id: 5, title: 'Unblock item 6' }), itemView({ id: 6, title: 'Six' }),
    ] }) }));
    render(<WaitingRoute store={store} />);
    const li = document.querySelector<HTMLElement>('li:has([data-item="5"])')!;
    expect(within(li).getByRole('link', { name: 'item 6' }).getAttribute('href')).toBe('/waiting/6');
  });
});
