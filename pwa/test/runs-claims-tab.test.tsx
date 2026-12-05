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
import { ClaimsPanel } from '../src/ledgers/ClaimsPanel';
import { programmeClaimsOf } from '../src/ledgers/claimsPanel';
import type { ClosedRead, ProgrammeRunsView } from '../src/ledgers/ProgrammeRuns';
import { RunsClaimsTab } from '../src/ledgers/RunsClaimsTab';
import { RunsPanel, type RunsPanelProps } from '../src/ledgers/RunsPanel';
import { BREAK_REFUSAL_TEXT, CLAIMS_FAILED, NO_CLAIMS, NO_TICKET_TITLE } from '../src/ledgers/runsClaimsWords';
import { COPY_FAILED } from '../src/fleet/TroubleCard';
import { effectiveValue, stripComments } from './cssRule';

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
    quietMs: null, tickets: new Map(), epicHref: (k) => `/programmes/prog-a/epics/${k}`, epoch: 0, onReload: () => {},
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
    const tickets = new Map([[13, [{ key: 'T-1', epic: 'E-1' }]]]);
    render(<RunsPanel {...panel({ open: [live(12), live(13)], tickets })} />);
    const none = document.querySelector('li[data-run="12"] [data-col="ticket"] [title]')!;
    expect(none.getAttribute('title')).toBe(NO_TICKET_TITLE);
    expect(screen.getByRole('link', { name: 'T-1' }).getAttribute('href')).toBe('/programmes/prog-a/epics/E-1');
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

  it('a failed next page keeps the held rows and says so with Try again, which reads that page again', () => {
    const moreClosed = vi.fn();
    render(<RunsPanel {...panel({ closed: okClosed([hit(5, NOW - HOUR)], { next: { beforeAt: 1, beforeId: 1 }, more: 'failed' }), moreClosed })} />);
    expect(document.querySelector('li[data-run="5"]')).not.toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('Could not load closed waves. Try again.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(moreClosed).toHaveBeenCalledTimes(1);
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
