// Landing order wave 5k, Task 7 (F8, R8): a card's landing line joins `FleetCards`' view-hold key, on
// `programme-box-card.test.tsx`'s pattern (`useHoldView` mocked to record its key) with `useLandingLines` mocked to answer
// fixed states. A card with no line keeps exactly today's part.
//
// Desktop polish wave 216 (plan wave E3, the coordinator's ruling 4): the card draws a one-line marker for its line,
// which opens the line in a sheet, so its part of the key is the marker's presence alone. The cases of waves 5k and 192
// that measured the block on the card (its row count, status letter, stale mark and fold) went with the block.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { UpdatesView } from '../../shared/api';
import { FleetCards } from '../src/fleet/FleetCards';
import { resetLandingLineOpen } from '../src/fleet/foldState';
import type { LandingCardState } from '../src/fleet/landingLineView';
import { api } from '../src/lib/api';
import { resetAcks } from '../src/lib/seen';
import { createFleetStore } from '../src/stores/fleet';
import { renderFleet } from './fleetHost';
import { sess } from './rollupFixture';
import { LANDING_ROUTE_WORDS, LINE_TITLE, WITHDRAW_LABEL } from '../src/fleet/landingWords';
import { lineView, stateOf } from './landingLineFixture';

const holdKeys = vi.hoisted((): string[] => []);
vi.mock('../src/fleet/useHoldView', async (load) => {
  const real = await load<typeof import('../src/fleet/useHoldView')>();
  return { useHoldView: (...args: Parameters<typeof real.useHoldView>): void => { holdKeys.push(args[1]); real.useHoldView(...args); } };
});
const lines = vi.hoisted(() => ({ states: new Map<string, unknown>() as ReadonlyMap<string, unknown>, reload: (): void => {} }));
vi.mock('../src/fleet/useLandingLines', () => ({ LANDING_LINE_POLL_MS: 60_000, useLandingLines: () => lines }));

beforeEach(() => {
  resetLandingLineOpen();
  window.localStorage.clear();
  resetAcks();
  holdKeys.length = 0;
  lines.states = new Map();
  vi.spyOn(api, 'updates').mockReturnValue(new Promise<UpdatesView>(() => {}));
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const noop = (): void => {};
const flush = async (): Promise<void> => { await act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); }); };
const partOf = (key: string, project: string): string => key.split('|').find((p) => p.startsWith(`${project}:`)) ?? '<none>';
const markerOf = (project: string): HTMLElement => screen.getByRole('button', { name: new RegExp(`^Landing line of ${project}: `) });
const fleetStore = (): ReturnType<typeof createFleetStore> => {
  const store = createFleetStore({
    makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket,
  });
  store.setState({ conn: 'open', fleetFrameSeen: true, runsFrameSeen: true, runs: [], sessions: [sess('lane-a-one', 'project-a'), sess('lane-b-one', 'project-b')] });
  return store;
};

describe('the landing part of the view-hold key (F8, R8; wave 216: the marker)', () => {
  it('a card with a line gains ~m, and keeps it stale, paused and with a row fewer; a card with none keeps today\'s part', () => {
    const view = renderFleet(<FleetCards selectedId={null} onOpen={noop} />, fleetStore());
    const today = holdKeys.at(-1)!;
    expect(partOf(today, 'project-a')).not.toContain('~');
    expect(partOf(today, 'project-b')).not.toContain('~');

    const running = stateOf(lineView());
    lines.states = new Map<string, LandingCardState>([['project-a', running], ['project-b', { kind: 'none' }]]);
    view.rerender(<FleetCards selectedId={null} onOpen={noop} />);
    const marked = today.replace(partOf(today, 'project-a'), `${partOf(today, 'project-a')}~m`);
    expect(holdKeys.at(-1)).toBe(marked);

    if (running.kind !== 'line') throw new Error('not a line');
    for (const next of [
      { ...running, stale: { text: LANDING_ROUTE_WORDS['landing-fenced'].text, scope: 'box' as const, outcomeUnknown: false } },
      stateOf(lineView({ operatorPaused: true }, { paused: true, by: ['operator'], head: undefined } as never)),
      stateOf(lineView({ entries: lineView().entries.filter((x) => x.pr !== 109) })),
    ]) {
      lines.states = new Map<string, LandingCardState>([['project-a', next]]);
      view.rerender(<FleetCards selectedId={null} onOpen={noop} />);
      expect(holdKeys.at(-1)).toBe(marked);
    }
  });
});

describe('the project card draws its line\'s marker, never the line (wave 216)', () => {
  it('no card in the list draws a landing line region; each card with a line draws its one marker, with the count', () => {
    lines.states = new Map<string, LandingCardState>([['project-a', stateOf(lineView())], ['project-b', { kind: 'none' }]]);
    renderFleet(<FleetCards selectedId={null} onOpen={noop} />, fleetStore());
    expect(screen.queryByRole('region', { name: /^Landing line of / })).toBeNull();
    expect(screen.queryByRole('button', { name: LINE_TITLE })).toBeNull();
    expect(markerOf('project-a').textContent).toBe('5 in the landing line');
    expect(screen.queryByRole('button', { name: /^Landing line of project-b: / })).toBeNull();
  });

  it('the marker opens the same view in a sheet: the line, its pause control and its Withdraw doors; closing gives focus back', async () => {
    lines.states = new Map<string, LandingCardState>([['project-a', stateOf(lineView())]]);
    renderFleet(<FleetCards selectedId={null} onOpen={noop} />, fleetStore());
    const marker = markerOf('project-a');
    act(() => { marker.focus(); });
    fireEvent.click(marker);
    const dialog = screen.getByRole('dialog', { name: 'Landing line of project-a' });
    const region = within(dialog).getByRole('region', { name: 'Landing line of project-a' });
    fireEvent.click(within(region).getByRole('button', { name: LINE_TITLE }));
    expect(within(region).getByRole('button', { name: 'Pause line for project-a' })).toBeTruthy();
    expect(within(region).getByRole('button', { name: WITHDRAW_LABEL(104, 'project-a') })).toBeTruthy();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await flush();
    expect(screen.queryByRole('dialog', { name: 'Landing line of project-a' })).toBeNull();
    expect(document.activeElement).toBe(markerOf('project-a'));
  });

  it('the fold-state key is read in the sheet: a line opened there is open the next time the sheet opens', async () => {
    lines.states = new Map<string, LandingCardState>([['project-a', stateOf(lineView())]]);
    renderFleet(<FleetCards selectedId={null} onOpen={noop} />, fleetStore());
    fireEvent.click(markerOf('project-a'));
    const toggle = (): HTMLElement => within(screen.getByRole('dialog', { name: 'Landing line of project-a' })).getByRole('button', { name: LINE_TITLE });
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle());
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Landing line of project-a' }), { key: 'Escape' });
    await flush();
    fireEvent.click(markerOf('project-a'));
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
  });

  it('the sheet stays open when a re-read empties the line, and says so', () => {
    lines.states = new Map<string, LandingCardState>([['project-a', stateOf(lineView())]]);
    const view = renderFleet(<FleetCards selectedId={null} onOpen={noop} />, fleetStore());
    fireEvent.click(markerOf('project-a'));
    lines.states = new Map<string, LandingCardState>([['project-a', { kind: 'none' }]]);
    view.rerender(<FleetCards selectedId={null} onOpen={noop} />);
    const dialog = screen.getByRole('dialog', { name: 'Landing line of project-a' });
    expect(dialog.textContent).toContain('Nothing is in the landing line now.');
  });
});
