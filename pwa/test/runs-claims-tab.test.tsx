// The programme screen's Runs & claims tab (desktop polish wave 235; spec 2026-12-03 §4; plan 2026-12-05 §3, §4 and §6): its
// clients, its Claims panel with Break, and its Runs panel. Every fetch is injected; no case reaches a server. Placeholders only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ClaimSummary, ClaimsListAnswer, RunHit, RunSummary } from '../../shared/api';
import { createApi, type RunSignalsAnswer } from '../src/lib/api';
import { ApiError } from '../src/lib/apiError';
import { clearAuthLost } from '../src/lib/auth';
import { runPath } from '../src/lib/routes';
import { ClaimsPanel } from '../src/ledgers/ClaimsPanel';
import { programmeClaimsOf } from '../src/ledgers/claimsTable';
import { runRowFacts } from '../src/ledgers/runsTable';
import type { ClosedRead, ProgrammeRunsView } from '../src/ledgers/ProgrammeRuns';
import { RunsClaimsTab } from '../src/ledgers/RunsClaimsTab';
import { RunsPanel, SAID_HOLD_MS, type RunsPanelProps } from '../src/ledgers/RunsPanel';
import {
  BREAK_REFUSAL_TEXT, CLAIMS_FAILED, CLOSED_FAILED, NO_CLAIMS, NO_TICKET_TITLE, READING_MORE, breakMaybeLandedWords, moreShownWords,
} from '../src/ledgers/runsClaimsWords';
import { COPY_FAILED } from '../src/fleet/TroubleCard';
import { declaredValues, effectiveValue, stripComments } from './cssRule';

// Each row's facts are counted as the row draws (review 5045 F3): the decider runs once per row drawn, so its calls are the rows'
// renders. The real decider answers every call.
vi.mock('../src/ledgers/runsTable', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/ledgers/runsTable')>();
  return { ...real, runRowFacts: vi.fn(real.runRowFacts) };
});

const jsonResponse = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

afterEach(() => { cleanup(); clearAuthLost(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const NOW = Date.now();
const MIN = 60_000;
const HOUR = 60 * MIN;

const claim = (over: Partial<ClaimSummary> & { id: number }): ClaimSummary => ({
  project: 'project-a', paths: ['pwa/src/a.ts'], heldBy: 'worker-a', heldByUuid: null, intent: 'wave 3',
  runId: 412, state: 'live', createdAt: NOW - HOUR, renewedAt: NOW - MIN, expiresAt: NOW + 12 * MIN,
  hardExpiresAt: NOW - HOUR + 8 * HOUR, endedAt: null, endedBy: null, chainedFrom: null, ...over,
});
const answer = (claims: ClaimSummary[], recentlyLapsed: ClaimSummary[] = []): ClaimsListAnswer => ({ ok: true, claims, recentlyLapsed });

const live = (id: number, over: Partial<RunSummary> = {}): RunSummary => ({
  id, program: 'prog-a', programTitle: 'Programme A', kind: 'work', reviews: null, wave: id, waveOf: null, project: 'project-a',
  homeProject: 'project-a', branch: `ws/w${id}`, workspace: `w${id}`, state: 'working', claimedBy: 'prog-a-coord', sessionId: `w${id}`,
  handoffCommit: null, items: { done: 1, total: 3 }, reviewCap: { rounds: 1, cap: 3, askedAt: null, liftedAt: null, granted: 0, askHandledAt: null, coordLift: null },
  openedAt: NOW - HOUR, dispatchedAt: NOW - 50 * MIN, closedAt: null, lastMoveAt: NOW - 4 * MIN, stuck: null,
  ...over,
} as RunSummary);
const hit = (id: number, closedAt: number, over: Partial<RunHit> = {}): RunHit => ({
  id, program: 'prog-a', programTitle: 'Programme A', wave: id, waveOf: null, kind: 'work', reviews: null, state: 'done',
  project: 'project-a', workspace: `w${id}`, branch: `ws/w${id}`, claimedBy: 'prog-a-coord', openedAt: closedAt - HOUR, closedAt,
  runTitle: null, closedBy: 'coordinator', closeDetail: null, ...over,
});
const okClosed = (runs: RunHit[], over: Partial<Extract<ClosedRead, { kind: 'ok' }>> = {}): ClosedRead =>
  ({ kind: 'ok', runs, next: null, more: 'idle', ...over });
const signals = (suite: 'green' | 'red'): RunSignalsAnswer =>
  ({ ok: true, signals: { signals: { suite: { ok: true, value: suite } } } } as unknown as RunSignalsAnswer);

function panel(over: Partial<RunsPanelProps> = {}): RunsPanelProps {
  return {
    open: [], closed: okClosed([]), retryClosed: () => {}, moreClosed: () => {}, sessions: [], fleetFrameSeen: true, runsHeard: true,
    quietMs: null, tickets: { byRun: new Map(), why: 'none' }, epicHref: (k) => `/programmes/prog-a/epics/${k}`, epoch: 0, onReload: () => {},
    readSignals: vi.fn(async () => signals('green')), ...over,
  };
}

describe('the two clients, one per door', () => {
  it('projectClaims asks GET /api/claims for one project, its name encoded', async () => {
    const spy = vi.fn(async () => jsonResponse(200, { ok: true, claims: [], recentlyLapsed: [] }));
    const got = await createApi(spy as unknown as typeof fetch).projectClaims('project a');
    expect(got).toEqual({ ok: true, claims: [], recentlyLapsed: [] });
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit | undefined];
    expect(url).toBe('/api/claims?project=project%20a');
    expect(init?.method ?? 'GET').toBe('GET');
  });

  it('breakClaim posts to the break door with no body, and a refusal rejects with its body', async () => {
    const spy = vi.fn(async () => jsonResponse(200, { ok: true, state: 'broken' }));
    expect(await createApi(spy as unknown as typeof fetch).breakClaim(87)).toEqual({ ok: true, state: 'broken' });
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/claims/87/break');
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
    const refused = vi.fn(async () => jsonResponse(409, { ok: false, error: 'claim-terminal', state: 'lapsed' }));
    await expect(createApi(refused as unknown as typeof fetch).breakClaim(87)).rejects.toMatchObject({ status: 409, body: { error: 'claim-terminal', state: 'lapsed' } });
  });

  it('breakClaim tells a 2xx it cannot read (the break may have landed) from a request that never left', async () => {
    const garbled = vi.fn(async () => new Response('<html>a proxy page</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    expect(await createApi(garbled as unknown as typeof fetch).breakClaim(87)).toBe('unreadable');
    const offline = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    await expect(createApi(offline as unknown as typeof fetch).breakClaim(87)).rejects.toBeInstanceOf(TypeError);
  });
});

describe('the Claims panel', () => {
  const rows = (claims: ClaimSummary[]) => programmeClaimsOf([answer(claims)], new Set([412, 413]), NOW);

  it('draws each claim: its number and state, its paths in full, its project, run, holder, intent and lease; Break on an active one only', () => {
    render(<ClaimsPanel claims={rows([claim({ id: 87, paths: ['pwa/src/a.ts', 'pwa/src/b.ts'] }), claim({ id: 80, state: 'released', endedAt: NOW - 3 * MIN })])}
      sessionIds={new Set(['worker-a'])} onReload={() => {}} />);
    const one = document.querySelector<HTMLElement>('li[data-claim="87"]')!;
    expect(one.dataset.word).toBe('active');
    expect(within(one).getByText('#87')).toBeTruthy();
    expect(within(one).getByText('active').getAttribute('data-tone')).toBe('accent');
    expect([...one.querySelectorAll('.prc-path')].map((p) => p.textContent)).toEqual(['pwa/src/a.ts', 'pwa/src/b.ts']);
    expect(within(one).getByText('project-a')).toBeTruthy();
    expect(within(one).getByRole('link', { name: 'Open run 412' }).getAttribute('href')).toBe('/runs/412');
    expect(within(one).getByRole('link', { name: 'worker-a' }).getAttribute('href')).toBe('/s/worker-a');
    expect(within(one).getByText('wave 3')).toBeTruthy();
    expect(within(one).getByRole('button', { name: 'Break claim 87' })).toBeTruthy();
    const ended = document.querySelector<HTMLElement>('li[data-claim="80"]')!;
    expect(ended.textContent).toContain('released 3m ago');
    expect(within(ended).queryByRole('button')).toBeNull();
  });

  it('a holder outside the fleet frame is its name, not a link', () => {
    render(<ClaimsPanel claims={rows([claim({ id: 87, heldBy: 'worker-gone' })])} sessionIds={new Set()} onReload={() => {}} />);
    expect(screen.queryByRole('link', { name: 'worker-gone' })).toBeNull();
    expect(screen.getByText('worker-gone')).toBeTruthy();
  });

  it('an empty list says so; a failed read says so with Try again, which re-reads; nothing is drawn before the first answer', () => {
    const onReload = vi.fn();
    const view = render(<ClaimsPanel claims={[]} sessionIds={new Set()} onReload={onReload} />);
    expect(screen.getByText(NO_CLAIMS)).toBeTruthy();
    view.rerender(<ClaimsPanel claims="failed" sessionIds={new Set()} onReload={onReload} />);
    expect(screen.getByRole('alert').textContent).toContain(CLAIMS_FAILED);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onReload).toHaveBeenCalledTimes(1);
    view.rerender(<ClaimsPanel claims="reading" sessionIds={new Set()} onReload={onReload} />);
    expect(screen.queryByText(NO_CLAIMS)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Break asks first, naming the claim, holder, path and run; Cancel breaks nothing', () => {
    const call = vi.fn(async () => ({ ok: true, state: 'broken' }));
    render(<ClaimsPanel claims={rows([claim({ id: 87, paths: ['pwa/src/a.ts', 'pwa/src/b.ts', 'pwa/src/c.ts'] })])} sessionIds={new Set()} onReload={() => {}} call={call} />);
    fireEvent.click(screen.getByRole('button', { name: 'Break claim 87' }));
    const sheet = screen.getByRole('dialog', { name: 'Break claim #87?' });
    expect(sheet.textContent).toContain('worker-a holds pwa/src/a.ts and 2 more for run #412. Breaking it ends the claim now; the holder is not told.');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(call).not.toHaveBeenCalled();
  });

  it('Break calls the door once, closes the sheet and re-reads', async () => {
    const call = vi.fn(async () => ({ ok: true, state: 'broken' }));
    const onReload = vi.fn();
    render(<ClaimsPanel claims={rows([claim({ id: 87 })])} sessionIds={new Set()} onReload={onReload} call={call} />);
    fireEvent.click(screen.getByRole('button', { name: 'Break claim 87' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Break' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith(87);
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  // One case per refusal the door or its gate can answer, the network failure and a word this build does not hold included.
  const REFUSALS: [string, unknown, string][] = [
    ['lapsed', new ApiError(409, { ok: false, error: 'claim-terminal', state: 'lapsed' }), BREAK_REFUSAL_TEXT.lapsed],
    ['released', new ApiError(409, { ok: false, error: 'claim-terminal', state: 'released' }), BREAK_REFUSAL_TEXT.released],
    ['broken', new ApiError(409, { ok: false, error: 'claim-terminal', state: 'broken' }), BREAK_REFUSAL_TEXT.broken],
    ['unknown-claim', new ApiError(404, { ok: false, error: 'unknown-claim' }), BREAK_REFUSAL_TEXT['unknown-claim']],
    ['unauthenticated', new ApiError(401, { ok: false, error: 'unauthenticated' }), BREAK_REFUSAL_TEXT.unauthenticated],
    ['unsent', new TypeError('offline'), BREAK_REFUSAL_TEXT.unsent],
    ['proxy page', new ApiError(502, '<html>bad gateway</html>'), BREAK_REFUSAL_TEXT.unsent],
  ];
  for (const [name, err, sentence] of REFUSALS) {
    it(`a ${name} refusal stays in the sheet as its sentence, the Break button usable again, and the panel re-reads`, async () => {
      const call = vi.fn(async () => { throw err; });
      const onReload = vi.fn();
      render(<ClaimsPanel claims={rows([claim({ id: 87 })])} sessionIds={new Set()} onReload={onReload} call={call} />);
      fireEvent.click(screen.getByRole('button', { name: 'Break claim 87' }));
      const sheet = screen.getByRole('dialog');
      fireEvent.click(within(sheet).getByRole('button', { name: 'Break' }));
      await waitFor(() => expect(within(sheet).getByRole('alert').textContent).toBe(sentence));
      expect(within(sheet).getByRole('button', { name: 'Break' })).not.toBeDisabled();
      expect(onReload).toHaveBeenCalledTimes(1);
      expect(call).toHaveBeenCalledTimes(1);
    });
  }
});

describe('the Runs panel', () => {
  it('a row draws its run link, wave, project, state, hand-off, branch, suite, rounds, items and last activity, with a label per cell', async () => {
    const sha = 'abcdef0123456789abcdef0123456789abcdef01';
    render(<RunsPanel {...panel({ open: [live(12, { handoffCommit: sha })] })} />);
    const row = document.querySelector<HTMLElement>('li.prc-row[data-run="12"]')!;
    expect(within(row).getByRole('link', { name: 'Open run 12' }).getAttribute('href')).toBe('/runs/12');
    expect(row.textContent).toContain('W12');
    expect(row.querySelector('[data-col="tip"]')!.textContent).toContain('abcdef0');
    expect(row.querySelector('[data-col="tip"]')!.textContent).toContain('ws/w12');
    expect(row.querySelector('[data-col="rounds"]')!.textContent).toContain('1 of 3 rounds');
    expect(row.querySelector('[data-col="items"]')!.textContent).toContain('1/3');
    expect(row.querySelector('[data-col="last"]')!.textContent).toContain('4m ago');
    expect(row.querySelector('[data-col="last"] .prc-value')!.getAttribute('title')).not.toBeNull();
    await waitFor(() => expect(row.querySelector('[data-col="suite"]')!.textContent).toContain('suite green'));
    for (const cell of row.querySelectorAll('.prc-cell')) expect(cell.querySelector('.sr-only')!.textContent).toMatch(/: $/);
  });

  it('a run no ticket names shows a dash that says why; a named one links its epic', () => {
    const byRun = new Map([[13, [{ key: 'T-1', epic: 'E-1' }]]]);
    render(<RunsPanel {...panel({ open: [live(12), live(13)], tickets: { byRun, why: 'none' } })} />);
    const none = document.querySelector('li[data-run="12"] [data-col="ticket"] [title]')!;
    expect(none.getAttribute('title')).toBe(NO_TICKET_TITLE.none);
    expect(screen.getByRole('link', { name: 'T-1' }).getAttribute('href')).toBe('/programmes/prog-a/epics/E-1');
  });

  it('the dash says why by the plan read\'s state: not read yet, no plan read on this server, failed, or no plan (review 5045 F8)', () => {
    for (const why of ['reading', 'absent', 'failed', 'no-plan'] as const) {
      const r = render(<RunsPanel {...panel({ open: [live(12)], tickets: { byRun: new Map(), why } })} />);
      expect(document.querySelector('li[data-run="12"] [data-col="ticket"] [title]')!.getAttribute('title'), why).toBe(NO_TICKET_TITLE[why]);
      r.unmount();
    }
  });

  it('no hand-off yet says so; a hand-off copies its full commit and says Copied only once the clipboard took it', async () => {
    const sha = 'abcdef0123456789abcdef0123456789abcdef01';
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<RunsPanel {...panel({ open: [live(12), live(13, { handoffCommit: sha })] })} />);
    expect(document.querySelector('li[data-run="12"] [data-col="tip"]')!.textContent).toContain('no hand-off yet');
    fireEvent.click(screen.getByRole('button', { name: /^Copy .*13/ }));
    expect(writeText).toHaveBeenCalledWith(sha);
    await waitFor(() => expect(document.querySelector('li[data-run="13"] [role="status"]')!.textContent).toBe('Copied'));
  });

  it('a refused copy says how to copy by hand', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => { throw new Error('denied'); }) } });
    render(<RunsPanel {...panel({ open: [live(13, { handoffCommit: 'abcdef0123456789abcdef0123456789abcdef01' })] })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Copy .*13/ }));
    await waitFor(() => expect(document.querySelector('li[data-run="13"] [role="status"]')!.textContent).toBe(COPY_FAILED));
  });

  it('says nothing while the clipboard has not answered', async () => {
    let settle: () => void = () => {};
    const writeText = vi.fn(() => new Promise<void>((resolve) => { settle = resolve; }));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<RunsPanel {...panel({ open: [live(13, { handoffCommit: 'abcdef0123456789abcdef0123456789abcdef01' })] })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Copy .*13/ }));
    await act(async () => { await Promise.resolve(); });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(document.querySelector('li[data-run="13"] [role="status"]')!.textContent).toBe('');
    await act(async () => { settle(); });
    await waitFor(() => expect(document.querySelector('li[data-run="13"] [role="status"]')!.textContent).toBe('Copied'));
  });

  // The press decides, not the hold (review 5053 P5): a second Copy while "Copied" still stands empties the status at once, so the
  // second "Copied" is a change again.
  it('a second Copy while Copied still stands empties the status at the press, then says Copied again', async () => {
    let settle: () => void = () => {};
    const writeText = vi.fn(() => new Promise<void>((resolve) => { settle = resolve; }));
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<RunsPanel {...panel({ open: [live(13, { handoffCommit: 'abcdef0123456789abcdef0123456789abcdef01' })] })} />);
    const status = (): string => document.querySelector('li[data-run="13"] [role="status"]')!.textContent ?? '';
    fireEvent.click(screen.getByRole('button', { name: /^Copy .*13/ }));
    await act(async () => { settle(); });
    await waitFor(() => expect(status()).toBe('Copied'));
    fireEvent.click(screen.getByRole('button', { name: /^Copy .*13/ }));
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(status()).toBe('');
    await act(async () => { settle(); });
    await waitFor(() => expect(status()).toBe('Copied'));
  });

  it('clears Copied once it has been said, so a second Copy is said again (review 5045 F6)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => {}) } });
      render(<RunsPanel {...panel({ open: [live(13, { handoffCommit: 'abcdef0123456789abcdef0123456789abcdef01' })] })} />);
      const status = (): string => document.querySelector('li[data-run="13"] [role="status"]')!.textContent ?? '';
      for (let i = 0; i < 2; i++) {
        fireEvent.click(screen.getByRole('button', { name: /^Copy .*13/ }));
        await act(async () => { await Promise.resolve(); await Promise.resolve(); });
        expect(status()).toBe('Copied');
        act(() => { vi.advanceTimersByTime(SAID_HOLD_MS); });
        expect(status()).toBe('');
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads one suite per live work run, none for a review, and Finished rows only once drawn', async () => {
    const readSignals = vi.fn(async (_id: number) => signals('green'));
    render(<RunsPanel {...panel({ open: [live(12), live(13, { kind: 'review', reviews: 12 })], closed: okClosed([hit(5, NOW - HOUR)]), readSignals })} />);
    await waitFor(() => expect(readSignals).toHaveBeenCalledTimes(1));
    expect(readSignals.mock.calls[0]![0]).toBe(12);
    fireEvent.click(screen.getByRole('button', { name: /^Finished/ }));
    await waitFor(() => expect(readSignals).toHaveBeenCalledTimes(2));
    expect(readSignals.mock.calls[1]![0]).toBe(5);
  });

  it('Finished is folded while a run is live and open when none is; it says how many it holds and whether more exist', () => {
    const view = render(<RunsPanel {...panel({ open: [live(12)], closed: okClosed([hit(5, NOW - HOUR), hit(4, NOW - 2 * HOUR)]) })} />);
    const fold = screen.getByRole('button', { name: 'Finished · 2' });
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    expect(fold.getAttribute('aria-controls')).toBeNull();
    expect(document.querySelector('li[data-run="5"]')).toBeNull();
    fireEvent.click(fold);
    expect(fold.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(fold.getAttribute('aria-controls')!)!.querySelector('li[data-run="5"]')).not.toBeNull();
    view.unmount();
    render(<RunsPanel {...panel({ open: [], closed: okClosed([hit(5, NOW - HOUR)], { next: { beforeAt: 1, beforeId: 1 } }) })} />);
    expect(screen.getByRole('button', { name: 'Finished · 1+' }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('No run is open.')).toBeTruthy();
  });

  it('draws Finished 20 at a time; Show 20 more draws the next 20, and reading past what is held asks for the next page', () => {
    const many = Array.from({ length: 45 }, (_, i) => hit(100 - i, NOW - (i + 1) * MIN));
    const moreClosed = vi.fn();
    const view = render(<RunsPanel {...panel({ closed: okClosed(many, { next: { beforeAt: 1, beforeId: 1 } }), moreClosed })} />);
    const drawn = (): number => document.querySelectorAll('.prc-fold-body li.prc-row').length;
    expect(drawn()).toBe(20);
    fireEvent.click(screen.getByRole('button', { name: 'Show 20 more' }));
    expect(drawn()).toBe(40);
    expect(moreClosed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Show 20 more' }));
    expect(drawn()).toBe(45);
    expect(moreClosed).toHaveBeenCalledTimes(1);
    view.rerender(<RunsPanel {...panel({ closed: okClosed(many, { next: null }), moreClosed })} />);
    expect(screen.queryByRole('button', { name: 'Show 20 more' })).toBeNull();
  });

  // Show more keeps the focus (review 5045 F5): it stays enabled while the next page reads and says so, a status says how many
  // rows each press added, and a press that draws the last rows moves the focus to the first new row as the button leaves.
  const more = (): HTMLElement => screen.getByRole('button', { name: 'Show 20 more' });
  const moreSaid = (): string => document.querySelector('.prc-more-said')!.textContent ?? '';
  const drawnIds = (): number[] => [...document.querySelectorAll<HTMLElement>('.prc-fold-body li.prc-row')].map((li) => Number(li.dataset.run));
  const many = (n: number, from = 100): RunHit[] => Array.from({ length: n }, (_, i) => hit(from - i, NOW - (i + 1) * HOUR));

  it('Show more stays enabled while the next page reads, says it is reading, then says how many rows it added', () => {
    const moreClosed = vi.fn();
    const first = many(45);
    const view = render(<RunsPanel {...panel({ closed: okClosed(first, { next: { beforeAt: 1, beforeId: 1 } }), moreClosed })} />);
    expect(moreSaid()).toBe('');
    fireEvent.click(more());
    expect(moreSaid()).toBe(moreShownWords(20));
    fireEvent.click(more());
    expect(moreClosed).toHaveBeenCalledTimes(1);
    view.rerender(<RunsPanel {...panel({ closed: okClosed(first, { next: { beforeAt: 1, beforeId: 1 }, more: 'reading' }), moreClosed })} />);
    expect(more()).not.toBeDisabled();
    expect(more().getAttribute('aria-busy')).toBe('true');
    expect(moreSaid()).toBe(READING_MORE);
    fireEvent.click(more());
    expect(drawnIds().length).toBe(45);
    view.rerender(<RunsPanel {...panel({ closed: okClosed(many(70), { next: { beforeAt: 1, beforeId: 1 } }), moreClosed })} />);
    expect(drawnIds().length).toBe(60);
    expect(moreSaid()).toBe(moreShownWords(20));
    expect(more().getAttribute('aria-busy')).toBe('false');
  });

  it('a press that draws the last rows moves the focus to the first new row, never the page', () => {
    render(<RunsPanel {...panel({ closed: okClosed(many(30), { next: null }) })} />);
    more().focus();
    fireEvent.click(more());
    expect(screen.queryByRole('button', { name: 'Show 20 more' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Open run 80' }));
    expect(moreSaid()).toBe(moreShownWords(10));
  });

  // Every press that adds rows is said again (review 5053 F1): the one polite region keeps its place, and each press puts a fresh
  // node in it, so a count the same as the last press's is still a change a screen reader announces.
  it('says every press that adds rows afresh in the one polite region, the same count twice included', () => {
    render(<RunsPanel {...panel({ closed: okClosed(many(90), { next: null }) })} />);
    const region = document.querySelector('.prc-more-said')!;
    const said: Node[] = [];
    for (let press = 0; press < 3; press++) {
      fireEvent.click(more());
      expect(document.querySelector('.prc-more-said')).toBe(region);
      expect(region.getAttribute('role')).toBe('status');
      expect(region.textContent).toBe(moreShownWords(20));
      const node = region.firstChild!;
      expect(said, `press ${press + 1} put no new node in the status`).not.toContain(node);
      for (const old of said) expect(old.isConnected).toBe(false);
      said.push(node);
    }
    expect(drawnIds()).toHaveLength(80);
  });

  // A press that draws nothing is never counted (review 5053 A1, A3, P6): here every held row is drawn before the press, so a page
  // that fails empties the reading status with no count and drops the rows the press asked for; a press while it has failed draws
  // nothing and reads nothing (Try again reads it); and a fold closed while a press waits says nothing, never a negative count. A
  // press that drew held rows before its page failed says them: the screen's case (review 5061 R3-F1).
  it('a page that fails empties the reading status, and a press while it has failed neither draws nor counts rows', () => {
    const moreClosed = vi.fn();
    const next = { beforeAt: 1, beforeId: 1 };
    const view = render(<RunsPanel {...panel({ closed: okClosed(many(20), { next }), moreClosed })} />);
    expect(moreClosed).toHaveBeenCalledTimes(1); // the drawn rows reach the end of what is held: the next page is read ahead
    view.rerender(<RunsPanel {...panel({ closed: okClosed(many(20), { next, more: 'reading' }), moreClosed })} />);
    fireEvent.click(more());
    expect(moreSaid()).toBe(READING_MORE);
    view.rerender(<RunsPanel {...panel({ closed: okClosed(many(20), { next, more: 'failed' }), moreClosed })} />);
    expect(moreSaid()).toBe('');
    expect(screen.getByRole('alert').textContent).toContain(CLOSED_FAILED);
    fireEvent.click(more());
    expect(drawnIds()).toHaveLength(20);
    expect(moreSaid()).toBe('');
    expect(moreClosed).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(moreClosed).toHaveBeenCalledTimes(2);
    view.rerender(<RunsPanel {...panel({ closed: okClosed(many(60), { next }), moreClosed })} />);
    expect(drawnIds()).toHaveLength(20);
    expect(moreSaid()).toBe('');
    fireEvent.click(more());
    expect(drawnIds()).toHaveLength(40);
    expect(moreSaid()).toBe(moreShownWords(20));
  });

  it('closing Finished while a press waits says nothing, never a negative count, and the press draws nothing when it lands', () => {
    const moreClosed = vi.fn();
    const next = { beforeAt: 1, beforeId: 1 };
    // No run is live, so Finished starts open.
    const view = render(<RunsPanel {...panel({ closed: okClosed(many(20), { next, more: 'reading' }), moreClosed })} />);
    const fold = (): HTMLElement => document.querySelector<HTMLElement>('.prc-fold')!;
    fireEvent.click(more());
    expect(moreSaid()).toBe(READING_MORE);
    fireEvent.click(fold());
    expect(fold().getAttribute('aria-expanded')).toBe('false');
    expect(moreSaid()).toBe('');
    view.rerender(<RunsPanel {...panel({ closed: okClosed(many(60), { next }), moreClosed })} />);
    expect(moreSaid()).toBe('');
    fireEvent.click(fold());
    expect(drawnIds()).toHaveLength(20);
    expect(moreSaid()).toBe('');
  });

  it('a re-read that holds fewer rows than a waiting press started from says no count, never a negative one', () => {
    const next = { beforeAt: 1, beforeId: 1 };
    const view = render(<RunsPanel {...panel({ closed: okClosed(many(50), { next }) })} />);
    fireEvent.click(more());
    expect(moreSaid()).toBe(moreShownWords(20));
    fireEvent.click(more());
    fireEvent.click(more());
    expect(moreSaid()).toBe(READING_MORE);
    view.rerender(<RunsPanel {...panel({ closed: okClosed(many(30), { next: null }) })} />);
    expect(drawnIds()).toHaveLength(30);
    expect(moreSaid()).toBe('');
  });

  it('a failed next page keeps the held rows and says so with Try again, which reads that page again', () => {
    const moreClosed = vi.fn();
    render(<RunsPanel {...panel({ closed: okClosed([hit(5, NOW - HOUR)], { next: { beforeAt: 1, beforeId: 1 }, more: 'failed' }), moreClosed })} />);
    expect(document.querySelector('li[data-run="5"]')).not.toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('Could not load closed waves. Try again.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(moreClosed).toHaveBeenCalledTimes(1);
  });

  // The memoisation, guarded deterministically (review 5045 F3; the 200-run timing case keeps its generous bounds for the loaded
  // queue runners): a row's facts are decided once per draw of that row, so their calls count the rows' renders.
  it('Show more draws only the new rows, and a clock tick draws again no Finished row whose words did not move', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(NOW);
    try {
      const facts = vi.mocked(runRowFacts);
      const drawsOf = (id: number): number => facts.mock.calls.filter((c) => c[0].run.id === id).length;
      // Row 100 closed 59m 45s ago: the tick below moves its words to "1h ago". Every other row closed hours ago.
      const closed = [hit(100, NOW - 59 * MIN - 45_000), ...Array.from({ length: 44 }, (_, i) => hit(99 - i, NOW - (i + 2) * HOUR))];
      render(<RunsPanel {...panel({ closed: okClosed(closed), readSignals: vi.fn(() => new Promise<never>(() => {})) })} />);
      expect(drawnIds()).toHaveLength(20);
      facts.mockClear();
      fireEvent.click(more());
      expect(drawnIds()).toHaveLength(40);
      const firstTwenty = closed.slice(0, 20).map((r) => r.id);
      const nextTwenty = closed.slice(20, 40).map((r) => r.id);
      for (const id of firstTwenty) expect(drawsOf(id), `row ${id} drawn again by Show more`).toBe(0);
      for (const id of nextTwenty) expect(drawsOf(id), `new row ${id}`).toBeGreaterThanOrEqual(1);
      facts.mockClear();
      act(() => { vi.advanceTimersByTime(30_000); });
      expect(document.querySelector('li[data-run="100"] [data-col="last"]')!.textContent).toContain('1h ago');
      expect(drawsOf(100)).toBeGreaterThanOrEqual(1);
      for (const id of [...firstTwenty.slice(1), ...nextTwenty]) expect(drawsOf(id), `row ${id} drawn again by the clock`).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  // The comparator's other direction (review 5061 R3-P1, R3-P2): a row is drawn again when its own run or its place moves. Each
  // case holds one props object, so the tickets, the sessions, the epic links and the suite reader keep their identity, and the
  // suite reader never answers, so no suite moves; only the run or its place does.
  describe('a row moves with its own run and place, every other input held', () => {
    const quiet = () => vi.fn(() => new Promise<never>(() => {}));
    const pill = (id: number): string => document.querySelector(`li[data-run="${id}"] .pw-pill`)!.textContent ?? '';
    const wordOf = (row: Parameters<typeof runRowFacts>[0]): string => runRowFacts(row, { tickets: new Map(), suites: new Map(), now: NOW }).state.word;

    it('a live run that moves draws its new state', () => {
      const props = panel({ open: [live(12), live(13)], readSignals: quiet() });
      const view = render(<RunsPanel {...props} />);
      const before = pill(13);
      const moved = live(13, { state: 'awaiting-review' });
      view.rerender(<RunsPanel {...props} open={[props.open[0]!, moved]} />);
      expect(pill(13)).toBe(wordOf({ live: true, run: moved }));
      expect(pill(13), 'the live row kept its old state').not.toBe(before);
    });

    it('a Finished run that moves draws its new state', () => {
      const props = panel({ closed: okClosed([hit(5, NOW - HOUR), hit(4, NOW - 2 * HOUR)]), readSignals: quiet() });
      const view = render(<RunsPanel {...props} />);
      const before = pill(5);
      const moved = hit(5, NOW - HOUR, { closedBy: 'operator' });
      view.rerender(<RunsPanel {...props} closed={okClosed([moved, hit(4, NOW - 2 * HOUR)])} />);
      expect(pill(5)).toBe(wordOf({ live: false, run: moved }));
      expect(pill(5), 'the Finished row kept its old state').not.toBe(before);
    });

    it('a review whose work run leaves the list stands alone and links that run; the review itself is the same object', () => {
      const work = live(12);
      const review = live(13, { kind: 'review', reviews: 12 });
      const props = panel({ open: [work, review], readSignals: quiet() });
      const view = render(<RunsPanel {...props} />);
      const row = (): HTMLElement => document.querySelector<HTMLElement>('li[data-run="13"]')!;
      expect(row().dataset.nested).toBe('true');
      expect(row().querySelector('.prc-reviews')).toBeNull();
      view.rerender(<RunsPanel {...props} open={[review]} />);
      expect(row().dataset.nested, 'the review still drawn nested').toBe('false');
      const link = row().querySelector<HTMLAnchorElement>('.prc-reviews');
      expect(link, 'the review drawn with no link to the run it reviews').not.toBeNull();
      expect(link!.getAttribute('href')).toBe(runPath(12));
    });
  });

  it('a stuck row carries Abandon on the row beside its run link', () => {
    const stuck = { reason: 'overtaken', cause: null, since: NOW - 86_400_000, closes: null };
    render(<RunsPanel {...panel({ open: [live(10, { stuck } as never), live(11)] })} />);
    const row = document.querySelector<HTMLElement>('li[data-run="10"]')!;
    expect(within(row).getByRole('button', { name: 'Abandon run 10' })).toBeTruthy();
    expect(within(row).getByRole('link', { name: 'Open run 10' })).toBeTruthy();
    expect(within(document.querySelector<HTMLElement>('li[data-run="11"]')!).queryByRole('button', { name: /Abandon/ })).toBeNull();
  });
});

describe('the tab', () => {
  const view = (open: RunSummary[], closed: ClosedRead): ProgrammeRunsView => ({
    open, card: null, row: null, rows: null, closed, retryClosed: () => {}, moreClosed: () => {}, reload: () => {},
  } as unknown as ProgrammeRunsView);
  const work = { state: 'none' } as never;

  it('reads claims once per distinct project of its runs, keeps only its own runs\' claims, and puts Stored secrets at its foot', async () => {
    const claims = vi.fn(async (project: string) => answer(project === 'project-a'
      ? [claim({ id: 87, runId: 12 }), claim({ id: 86, runId: 999 })] : [claim({ id: 70, project: 'project-b', runId: 5 })]));
    render(
      <RunsClaimsTab view={view([live(12)], okClosed([hit(5, NOW - HOUR, { project: 'project-b' })]))} work={work} sessions={[]}
        fleetFrameSeen runsHeard quietMs={null} epicHref={(k) => k} epoch={0}
        readers={{ claims, signals: async () => signals('green') }}>
        <section data-testid="stored-secrets" />
      </RunsClaimsTab>,
    );
    await waitFor(() => expect(document.querySelectorAll('li.prc-claim').length).toBe(2));
    expect(claims.mock.calls.map((c) => c[0]).sort()).toEqual(['project-a', 'project-b']);
    expect([...document.querySelectorAll<HTMLElement>('li.prc-claim')].map((c) => c.dataset.claim)).toEqual(['87', '70']);
    const order = [...document.querySelector('.prc-tab')!.children].map((c) => c.getAttribute('data-testid'));
    expect(order).toEqual(['programme-runs', 'programme-claims', 'stored-secrets']);
  });

  // Break through the panel's own read: the re-read after a break answers without the row (the project read carries live and
  // recently lapsed claims only), so the opener is gone by the time the focus would return to it (review 5045 F4, F7).
  const breakTab = (claims: () => Promise<ClaimsListAnswer>, breakClaim: (id: number) => Promise<unknown>) => render(
    <RunsClaimsTab view={view([live(412)], okClosed([]))} work={work} sessions={[]} fleetFrameSeen runsHeard quietMs={null}
      epicHref={(k) => k} epoch={0} readers={{ claims, signals: async () => signals('green'), breakClaim }} />,
  );
  const claimsHeading = (): HTMLElement => within(screen.getByTestId('programme-claims')).getByRole('heading', { name: 'Claims' });
  const claimsStatus = (): HTMLElement => within(screen.getByTestId('programme-claims')).getByRole('status');

  it('a break that lands says "Claim #87 broken" in a polite status and puts the focus on the panel heading, never the page', async () => {
    let broken = false;
    const claims = vi.fn(async () => answer(broken ? [] : [claim({ id: 87 })]));
    const breakClaim = vi.fn(async () => { broken = true; return { ok: true, state: 'broken' }; });
    breakTab(claims, breakClaim);
    const opener = await screen.findByRole('button', { name: 'Break claim 87' });
    expect(claimsStatus().textContent).toBe('');
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Break' }));
    await waitFor(() => expect(document.querySelector('li[data-claim="87"]')).toBeNull());
    expect(claims).toHaveBeenCalledTimes(2);
    expect(claimsStatus().textContent).toBe('Claim #87 broken');
    await waitFor(() => expect(document.activeElement).toBe(claimsHeading()));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(document.activeElement).toBe(claimsHeading());
  });

  it('a 2xx the console cannot read says the break may have landed, reads the list again and puts the focus on the heading', async () => {
    const claims = vi.fn(async () => answer([claim({ id: 87 })]));
    breakTab(claims, vi.fn(async () => 'unreadable'));
    // The row stays (the re-read still holds it), so the sheet gives the focus back to Break; the settled break moves it on to
    // the heading anyway, which only the "always" arm does (review 5053 P1).
    const opener = await screen.findByRole('button', { name: 'Break claim 87' });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Break' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(claimsStatus().textContent).toBe(breakMaybeLandedWords(87));
    await waitFor(() => expect(claims).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('button', { name: 'Break claim 87' })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(claimsHeading()));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(document.activeElement).toBe(claimsHeading());
  });

  it('a refusal that takes the row away leaves the sheet\'s Cancel putting the focus on the heading, never the page', async () => {
    let lapsed = false;
    const claims = vi.fn(async () => (lapsed
      ? answer([], [claim({ id: 87, state: 'lapsed', expiresAt: NOW - MIN, endedAt: NOW - MIN, endedBy: 'expired' })])
      : answer([claim({ id: 87 })])));
    const breakClaim = vi.fn(async () => { lapsed = true; throw new ApiError(409, { ok: false, error: 'claim-terminal', state: 'lapsed' }); });
    breakTab(claims, breakClaim);
    const opener = await screen.findByRole('button', { name: 'Break claim 87' });
    opener.focus();
    fireEvent.click(opener);
    const sheet = screen.getByRole('dialog');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Break' }));
    await waitFor(() => expect(within(sheet).getByRole('alert').textContent).toBe(BREAK_REFUSAL_TEXT.lapsed));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Break claim 87' })).toBeNull());
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(document.activeElement).toBe(claimsHeading()));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(document.activeElement).toBe(claimsHeading());
  });

  it('the Claims panel says it has none only once the runs are heard', async () => {
    const claims = vi.fn(async () => answer([]));
    const props = { view: view([], okClosed([])), work, sessions: [], fleetFrameSeen: true, quietMs: null,
      epicHref: (k: string) => k, epoch: 0, readers: { claims, signals: async () => signals('green') } };
    const r = render(<RunsClaimsTab {...props} runsHeard={false} />);
    await act(async () => { await new Promise((res) => setTimeout(res, 10)); });
    expect(screen.queryByText(NO_CLAIMS)).toBeNull();
    r.rerender(<RunsClaimsTab {...props} runsHeard />);
    await waitFor(() => expect(screen.getByText(NO_CLAIMS)).toBeTruthy());
  });

  it('Refresh (the epoch moving) reads the claims again', async () => {
    const claims = vi.fn(async () => answer([]));
    const props = { view: view([live(12)], okClosed([])), work, sessions: [], fleetFrameSeen: true, runsHeard: true, quietMs: null,
      epicHref: (k: string) => k, readers: { claims, signals: async () => signals('green') } };
    const r = render(<RunsClaimsTab {...props} epoch={0} />);
    await waitFor(() => expect(claims).toHaveBeenCalledTimes(1));
    await act(async () => { r.rerender(<RunsClaimsTab {...props} epoch={1} />); });
    await waitFor(() => expect(claims).toHaveBeenCalledTimes(2));
  });
});

describe('the tab\'s stylesheet', () => {
  const css = stripComments(readFileSync(path.join(__dirname, '../src/ledgers/programmeRuns.css'), 'utf8'));
  const work = stripComments(readFileSync(path.join(__dirname, '../src/ledgers/programmeWork.css'), 'utf8'));

  it('uses tokens only and names the ground under each root', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|\b44px\b/);
    expect(effectiveValue(css, '.prc-tab', 'background')).toBe('var(--bg-page)');
    for (const sel of ['.prc-runs', '.prc-claims']) expect(effectiveValue(css, sel, 'background'), sel).toBe('var(--bg-surface)');
  });

  it('keeps every empty live region in the accessibility tree: out of flow with no size, never display none (review 5045 F6)', () => {
    for (const sel of ['.prc-runs .prc-copied:empty', '.prc-runs .prc-more-said:empty', '.prc-claims .prc-said:empty']) {
      expect(declaredValues(css, sel, 'display'), sel).not.toContain('none');
      expect(effectiveValue(css, sel, 'position'), sel).toBe('absolute');
      expect(effectiveValue(css, sel, 'width'), sel).toBe('0');
      expect(effectiveValue(css, sel, 'height'), sel).toBe('0');
      expect(effectiveValue(css, sel, 'overflow'), sel).toBe('hidden');
    }
  });

  it('keeps every control at the tap floor on both axes', () => {
    for (const sel of ['.prc-tab .prc-link', '.prc-tab .prc-copy', '.prc-tab .prc-break', '.prc-tab .prc-abandon', '.prc-tab .prc-fold', '.prc-tab .prc-more', '.prc-tab .prc-retry']) {
      expect(effectiveValue(work, sel, 'min-height'), sel).toBe('var(--tap-min)');
      expect(effectiveValue(work, sel, 'min-width'), sel).toBe('var(--tap-min)');
    }
  });

  it('never scrolls sideways: every track may shrink and every word wraps', () => {
    for (const sel of ['.prc-tab', '.prc-row', '.prc-cells', '.prc-cell', '.prc-runs .prc-notes', '.prc-claim', '.prc-claim-paths']) {
      expect(effectiveValue(css, sel, 'min-width'), sel).toBe('0');
    }
    for (const sel of ['.prc-cell', '.prc-runs .prc-notes', '.prc-claims .prc-path', '.prc-runs .prc-sha']) {
      expect(effectiveValue(css, sel, 'overflow-wrap'), sel).toBe('anywhere');
    }
    expect(css).toMatch(/@container prc-runs \(min-width: 64rem\)\s*\{[^@]*\.prc-runs \.prc-header\s*\{\s*display:\s*grid/);
    const wide = /@container prc-runs \(min-width: 64rem\)\s*\{[^{]*\{\s*grid-template-columns:\s*([^;]+);/.exec(css)![1]!;
    for (const track of wide.match(/minmax\([^)]*\)|\S+/g)!) expect(track, track).toMatch(/^minmax\(0, /);
  });
});
