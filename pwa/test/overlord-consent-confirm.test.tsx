// The start consent's confirm (auto-start PR 4, Task 9; spec §3.2.1 C84, C85): what it shows, what it posts and through which
// step-up. It mounts no `useStepUp` of its own (F3): the host's handle is a prop, and a spy on the hook's module counts none.
// Neutral names only: the repository is public.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { RosterWire } from '../../shared/api';
import type { LaneArmQuizView, LaneArmRowView } from '../../shared/lane-arm';
import { CONSENT_LANES, type ConsentAnswer, type ConsentStartsWith } from '../../shared/overlord-consent';
import type { StepUp } from '../src/accounts/useStepUp';
import { ApiError, api } from '../src/lib/api';
import { ConsentConfirm, useLaneArmRead } from '../src/overlord/ConsentConfirm';
import { CONSENT_CONFIRM_WORDS as W, CONSENT_LANE_EFFECT, type LaneArmRead } from '../src/overlord/consentWords';
import { useFleetStore } from '../src/stores/fleet';
import { TEST_ROSTER } from './rosterFixture';

const stepUpHook = vi.hoisted(() => ({ calls: 0 }));
vi.mock('../src/accounts/useStepUp', async (orig) => {
  const real = await orig<typeof import('../src/accounts/useStepUp')>();
  return { ...real, useStepUp: (...args: Parameters<typeof real.useStepUp>) => { stepUpHook.calls += 1; return real.useStepUp(...args); } };
});

const NOW = Date.UTC(2026, 11, 5, 10, 0, 0);
const ROSTER: RosterWire[] = [
  { ...TEST_ROSTER[0]!, id: 'lane-a', label: 'Lane A', pool: 'pool-a' },
  { ...TEST_ROSTER[1]!, id: 'lane-b', label: 'Lane B', pool: 'pool-b' },
];
const POOLS = { pools: ['pool-a'], untagged: false };
const PROPOSAL: ConsentStartsWith = { model: 'opus', accountPools: POOLS, from: 'proposal' };
const answer = (startsWith: ConsentStartsWith | null, proposal: ConsentAnswer['proposal'] = { model: 'opus', accountPools: POOLS }): ConsentAnswer =>
  ({ read: { word: 'unconfirmed', why: 'never' }, proposal, startsWith });
const row = (lane: LaneArmRowView['lane'], live: boolean): LaneArmRowView => ({
  lane, stored: live ? 'live' : 'shadow', detail: null, live, updatedAt: null, imported: null, marker: null,
});
const quiz = (over: Partial<LaneArmQuizView> = {}): LaneArmQuizView => ({
  baseline: { state: 'not-yet' }, pending: { ok: true, runs: [] }, unattended: { state: 'none' }, ...over,
});
const read = (live: readonly string[] = [], q: LaneArmQuizView = quiz()): LaneArmRead => ({
  kind: 'read', view: { lanes: CONSENT_LANES.map((l) => row(l, live.includes(l))), quizBaseline: q },
});

function handle(over: Partial<StepUp> = {}): StepUp & { runAct: ReturnType<typeof vi.fn> } {
  return {
    needed: false, arm: 'passkey', ready: true, busy: false, notice: null, canRetry: false,
    confirm: vi.fn(), submitPassphrase: vi.fn(), retry: vi.fn(), actRefused: vi.fn(() => false),
    runAct: vi.fn(async (act: () => Promise<unknown>) => { await act(); return 'done' as const; }),
    ...over,
  } as StepUp & { runAct: ReturnType<typeof vi.fn> };
}
const onDone = vi.fn(async () => {});
let post: ReturnType<typeof vi.spyOn>;

function draw(consent: ConsentAnswer, laneArm: LaneArmRead = read(), stepUp: StepUp = handle()): ReturnType<typeof render> {
  return render(<ConsentConfirm consent={consent} laneArm={laneArm} now={NOW} stepUp={stepUp} onDone={onDone} />);
}
const confirm = (): HTMLElement => screen.getByRole('button', { name: W.confirm });

beforeEach(() => {
  stepUpHook.calls = 0;
  onDone.mockClear();
  post = vi.spyOn(api, 'overlordAutoStart').mockResolvedValue({ ok: true });
  act(() => useFleetStore.setState({ roster: ROSTER, accountsHeard: true }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('what it shows', () => {
  it('names the class and set that will start, with the class picker and the set only where they decide it', () => {
    const { container } = draw(answer(PROPOSAL));
    expect(container.querySelector('[data-consent-starts-with="proposal"]')?.textContent).toBe('It will start with: opus, pool-a.');
    expect(screen.getByRole('radio', { name: 'Opus' })).toHaveProperty('checked', true);
    expect(screen.getByRole('radio', { name: 'Fable' })).toHaveProperty('checked', false);
    expect(container.querySelector('[data-overlord-account-set]')).not.toBeNull();
    expect(container.querySelector('[data-set-box="pool-a"] input')).toHaveProperty('checked', true);
    expect(container.querySelector('[data-set-box="pool-b"] input')).toHaveProperty('checked', false);
  });

  it('hides both where a live row decides the start, and posts the row\'s own values', async () => {
    const { container } = draw(answer({ model: 'fable', accountPools: { pools: ['pool-b'], untagged: true }, from: 'row' }));
    expect(container.querySelector('[data-consent-starts-with="row"]')?.textContent).toBe('It will start with: fable, pool-b, untagged accounts.');
    expect(container.querySelector('[data-consent-pickers]')).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
    fireEvent.click(confirm());
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0]![0]).toMatchObject({ state: 'on', model: 'fable', accountPools: { pools: ['pool-b'], untagged: true } });
  });

  it('lists each lane that is not live with its full effect, and one box ticked by default', () => {
    const { container } = draw(answer(PROPOSAL));
    for (const lane of CONSENT_LANES) {
      const li = container.querySelector(`[data-consent-lane="${lane}"]`)!;
      for (const sentence of CONSENT_LANE_EFFECT[lane]) expect(li.textContent).toContain(sentence);
    }
    const box = within(container.querySelector('[data-consent-set-live]') as HTMLElement).getByRole('checkbox');
    expect(box).toHaveProperty('checked', true);
    expect(container.querySelectorAll('[data-consent-set-live]')).toHaveLength(1);
    expect(screen.getByText(W.setLiveToo)).toBeTruthy();
  });

  it('leaves a lane that is already live out, and draws no box when every lane is live', () => {
    const { container, rerender } = draw(answer(PROPOSAL), read(['continuity']));
    expect(container.querySelector('[data-consent-lane="continuity"]')).toBeNull();
    expect(container.querySelector('[data-consent-lane="anchor-slot"]')).not.toBeNull();
    rerender(<ConsentConfirm consent={answer(PROPOSAL)} laneArm={read([...CONSENT_LANES])} now={NOW} stepUp={handle()} onDone={onDone} />);
    expect(container.querySelector('[data-consent-lanes-block]')).toBeNull();
    expect(container.querySelector('[data-consent-set-live]')).toBeNull();
  });

  it('lists all three lanes while the Shadow lanes card is unread', () => {
    const { container } = draw(answer(PROPOSAL), { kind: 'unread' });
    expect(container.querySelectorAll('[data-consent-lane]')).toHaveLength(3);
    expect(container.querySelector('[data-consent-baseline-wait="unread"]')).not.toBeNull();
  });

  it('says the baseline wait where there is none recorded, and nothing where it is', () => {
    const { container, rerender } = draw(answer(PROPOSAL));
    expect(container.querySelector('[data-consent-baseline-wait="slot"]')?.textContent).toContain('next slot at');
    rerender(<ConsentConfirm consent={answer(PROPOSAL)} laneArm={read([], quiz({ baseline: { state: 'recorded' } } as Partial<LaneArmQuizView>))}
      now={NOW} stepUp={handle()} onDone={onDone} />);
    expect(container.querySelector('[data-consent-baseline-wait]')).toBeNull();
  });

  it('with no class and set known (the accounts unread) it offers no Confirm', () => {
    draw(answer(null, null));
    expect(screen.getByText(/accounts could not be read/)).toBeTruthy();
    expect(confirm()).toHaveProperty('disabled', true);
  });
});

describe('what it posts', () => {
  it('Confirm posts on with the class, set and lanes through the host\'s step-up, and then calls onDone', async () => {
    const stepUp = handle();
    draw(answer(PROPOSAL), read(['launch-profile']), stepUp);
    fireEvent.click(screen.getByRole('radio', { name: 'Fable' }));
    fireEvent.click(document.querySelector('[data-set-box="pool-b"] input')!);
    fireEvent.click(confirm());
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(stepUp.runAct).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]![0]).toEqual({
      state: 'on', model: 'fable', accountPools: { pools: ['pool-a', 'pool-b'], untagged: false }, lanes: ['anchor-slot', 'continuity'],
    });
  });

  it('an unticked box posts no lane', async () => {
    draw(answer(PROPOSAL));
    fireEvent.click(within(document.querySelector('[data-consent-set-live]') as HTMLElement).getByRole('checkbox'));
    fireEvent.click(confirm());
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0]![0]).toMatchObject({ state: 'on', lanes: [] });
  });

  it('every lane live posts no lane either', async () => {
    draw(answer(PROPOSAL), read([...CONSENT_LANES]));
    fireEvent.click(confirm());
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0]![0]).toMatchObject({ state: 'on', lanes: [] });
  });

  it('"Not by itself" posts off with no step-up, then calls onDone', async () => {
    const stepUp = handle();
    draw(answer(PROPOSAL), read(), stepUp);
    fireEvent.click(screen.getByRole('button', { name: W.notByItself }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(post.mock.calls).toEqual([[{ state: 'off' }]]);
    expect(stepUp.runAct).not.toHaveBeenCalled();
  });
});

describe('the refusals', () => {
  it('a step-up-required refusal draws Confirm it\'s you from the host\'s handle and waits for the operator', async () => {
    const stepUp = handle({ needed: true, arm: 'passphrase', runAct: vi.fn(async () => 'step-up' as const) } as Partial<StepUp>);
    const { container } = draw(answer(PROPOSAL), read(), stepUp);
    expect(container.querySelector('[data-step-up]')).not.toBeNull();
    fireEvent.click(confirm());
    await waitFor(() => expect(stepUp.runAct).toHaveBeenCalledTimes(1));
    expect(onDone).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it('a host that draws the step itself leaves it out', () => {
    const { container } = render(<ConsentConfirm consent={answer(PROPOSAL)} laneArm={read()} now={NOW} stepUp={handle({ needed: true, arm: 'passphrase' })} onDone={onDone} hostDrawsStep />);
    expect(container.querySelector('[data-step-up]')).toBeNull();
  });

  it('auth-off says sign-in is off and links Settings › Security', async () => {
    post.mockRejectedValue(new ApiError(501, { ok: false, error: 'auth-off' }));
    const { container } = draw(answer(PROPOSAL));
    fireEvent.click(confirm());
    const line = await waitFor(() => { const n = container.querySelector('[data-consent-refusal]'); expect(n).not.toBeNull(); return n!; });
    expect(line.textContent).toContain('sign-in is off');
    expect(within(line as HTMLElement).getByRole('link', { name: 'Settings › Security' }).getAttribute('href')).toBe('/settings/security');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('another refusal is quoted by its word and links nothing', async () => {
    post.mockRejectedValue(new ApiError(400, { ok: false, error: 'bad-request' }));
    const { container } = draw(answer(PROPOSAL));
    fireEvent.click(confirm());
    const line = await waitFor(() => { const n = container.querySelector('[data-consent-refusal]'); expect(n).not.toBeNull(); return n!; });
    expect(line.textContent?.trim()).toBe('Refused: bad-request');
    expect(within(line as HTMLElement).queryByRole('link')).toBeNull();
  });
});

describe('the Shadow lanes card still loading', () => {
  it('says it is reading, offers no Confirm yet, and does not call the baseline unread', () => {
    const { container } = draw(answer(PROPOSAL), { kind: 'loading' });
    expect(container.querySelector('[data-consent-lanes-loading]')?.textContent).toBe(W.readingLanes);
    expect(confirm()).toHaveProperty('disabled', true);
    expect(container.querySelector('[data-consent-baseline-wait]')).toBeNull();
    expect(screen.getByRole('button', { name: W.notByItself })).toHaveProperty('disabled', false);
  });

  it('Confirm is offered once the read has landed or failed; a failure says the baseline is unread', () => {
    const { container, rerender } = draw(answer(PROPOSAL), { kind: 'loading' });
    rerender(<ConsentConfirm consent={answer(PROPOSAL)} laneArm={{ kind: 'unread' }} now={NOW} stepUp={handle()} onDone={onDone} />);
    expect(confirm()).toHaveProperty('disabled', false);
    expect(container.querySelector('[data-consent-lanes-loading]')).toBeNull();
    expect(container.querySelector('[data-consent-baseline-wait="unread"]')).not.toBeNull();
  });

  it('the hook starts at loading, then reads, and a failed read is unread', async () => {
    let settle: (v: unknown) => void = () => {};
    const laneArm = vi.spyOn(api, 'laneArm').mockImplementation(() => new Promise((res) => { settle = res; }) as never);
    const { result } = renderHook(() => useLaneArmRead('confirm'));
    expect(result.current.kind).toBe('loading');
    settle({ lanes: [] });
    await waitFor(() => expect(result.current.kind).toBe('read'));
    cleanup();
    laneArm.mockRejectedValue(new Error('down'));
    const failed = renderHook(() => useLaneArmRead('confirm'));
    expect(failed.result.current.kind).toBe('loading');
    await waitFor(() => expect(failed.result.current.kind).toBe('unread'));
  });
});

describe('a hidden picker never posts a stale pick', () => {
  it('a class picked while the pickers showed is dropped when a live row decides the start', async () => {
    const { rerender } = draw(answer(PROPOSAL));
    fireEvent.click(screen.getByRole('radio', { name: 'Fable' }));
    const row: ConsentStartsWith = { model: 'opus', accountPools: POOLS, from: 'row' };
    rerender(<ConsentConfirm consent={answer(row)} laneArm={read()} now={NOW} stepUp={handle()} onDone={onDone} />);
    expect(screen.queryByRole('radio')).toBeNull();
    fireEvent.click(confirm());
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0]![0]).toMatchObject({ state: 'on', model: 'opus' });
  });
});

describe('the heading and the second choice', () => {
  it('its title is an h3 by default and an h4 where the host\'s card is an h3 itself', () => {
    const { rerender } = draw(answer(PROPOSAL));
    expect(screen.getByRole('heading', { name: W.title, level: 3 })).toBeTruthy();
    rerender(<ConsentConfirm consent={answer(PROPOSAL)} laneArm={read()} now={NOW} stepUp={handle()} onDone={onDone} level={4} />);
    expect(screen.getByRole('heading', { name: W.title, level: 4 })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: W.title, level: 3 })).toBeNull();
    expect(confirm()).toBeTruthy();
  });

  it('"Not by itself" is not offered on a consent that already reads off (it would post off again)', () => {
    const off: ConsentAnswer = { read: { word: 'off', values: { model: 'opus', accountPools: POOLS, lanes: [] } }, proposal: null, startsWith: PROPOSAL };
    draw(off);
    expect(screen.queryByRole('button', { name: W.notByItself })).toBeNull();
    expect(confirm()).toHaveProperty('disabled', false);
  });
});

describe('one step-up per screen (F3)', () => {
  it('mounts no useStepUp of its own', () => {
    draw(answer(PROPOSAL));
    expect(stepUpHook.calls).toBe(0);
  });
});
