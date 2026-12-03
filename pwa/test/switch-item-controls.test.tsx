// Overlord wave 311 (switch items, run 4796): a switch item's one control on Waiting on you. The tap's words come from the
// action, the line beneath it from the Shadow lanes row's own words (never the coordinator's text), Live's 409 opens the
// Shadow lanes card's own confirm and re-sends with the server's key, and a refusal is said with its detail.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LANE_ARM_TEXT, type LaneArmChoice, type LaneArmLane } from '../../shared/lane-arm';
import { laneArmItemAction } from '../../shared/ledgers';
import { ApiError } from '../src/lib/apiError';
import { ITEM_ACT_WORDS, SwitchItemControls, carriesControls, switchItemOf, switchItemRefusal } from '../src/ledgers/ItemActs';
import { LEDGER_REFUSAL_TEXT, SWITCH_ITEM_DECLINE_UNANSWERED, SWITCH_ITEM_GATE_TEXT } from '../src/lib/refusalWords';
import { itemView } from './ledgersFixture';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const WHY = 'The coordinator wrote this and the card never repeats it.';
const item = (lane: LaneArmLane, target: LaneArmChoice, over: Record<string, unknown> = {}) =>
  itemView({ id: 842, kind: 'do', why: WHY, action: laneArmItemAction(lane, target), ...over });
const confirmBody = (lane: LaneArmLane) => ({
  ok: false, error: 'confirm-required', lane, confirmKey: `${lane}:shadow:0`, facts: { stored: 'shadow', updatedAt: 0, shadowLog: '~/.cc-sessions/swap.log' },
});

describe('the switch item\'s control', () => {
  it('draws the tap from the action and the line from the row\'s own words, never the coordinator\'s', () => {
    render(<SwitchItemControls item={item('kit-launch', 'live')} call={vi.fn()} />);
    expect(screen.getByRole('button', { name: `Set live: ${LANE_ARM_TEXT.rows['kit-launch'].legend}` })).toBeTruthy();
    expect(screen.getByText(LANE_ARM_TEXT.rows['kit-launch'].liveNote)).toBeTruthy();
    expect(screen.queryByText(WHY)).toBeNull();
    cleanup();
    render(<SwitchItemControls item={item('kit-gateway', 'shadow')} call={vi.fn()} />);
    expect(screen.getByRole('button', { name: `Set to shadow: ${LANE_ARM_TEXT.rows['kit-gateway'].legend}` })).toBeTruthy();
    expect(screen.getByText(LANE_ARM_TEXT.rows['kit-gateway'].shadowNote)).toBeTruthy();
  });

  it('Shadow is one tap: the act is sent with no key, and onActed is told', async () => {
    const call = vi.fn().mockResolvedValue({ ok: true, switched: true });
    const onActed = vi.fn();
    render(<SwitchItemControls item={item('kit-gateway', 'shadow')} call={call} onActed={onActed} />);
    fireEvent.click(screen.getByRole('button', { name: /^Set to shadow/ }));
    await waitFor(() => expect(onActed).toHaveBeenCalledTimes(1));
    expect(call).toHaveBeenCalledWith(842, undefined);
  });

  it('Live: the 409 opens the Shadow lanes confirm with its words, and Go live re-sends with the server\'s key', async () => {
    const call = vi.fn()
      .mockRejectedValueOnce(new ApiError(409, confirmBody('kit-launch')))
      .mockResolvedValueOnce({ ok: true, switched: true });
    const onActed = vi.fn();
    render(<SwitchItemControls item={item('kit-launch', 'live')} call={call} onActed={onActed} />);
    fireEvent.click(screen.getByRole('button', { name: /^Set live/ }));
    await waitFor(() => expect(screen.getByText(LANE_ARM_TEXT.confirmTitle)).toBeTruthy());
    expect(onActed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: LANE_ARM_TEXT.confirmLabel }));
    await waitFor(() => expect(onActed).toHaveBeenCalledTimes(1));
    expect(call.mock.calls).toEqual([[842, undefined], [842, 'kit-launch:shadow:0']]);
  });

  it('the account gate\'s refusals are said as sentences at the server\'s own statuses, never as a code (review 4828 C)', async () => {
    for (const [status, code] of [[501, 'auth-off'], [401, 'unauthenticated'], [403, 'insecure-origin']] as const) {
      const call = vi.fn().mockRejectedValue(new ApiError(status, { ok: false, error: code }));
      const onActed = vi.fn();
      render(<SwitchItemControls item={item('kit-gateway', 'shadow')} call={call} onActed={onActed} />);
      fireEvent.click(screen.getByRole('button', { name: /^Set to shadow/ }));
      await waitFor(() => expect(screen.getByRole('status').textContent).toBe(SWITCH_ITEM_GATE_TEXT[code]));
      expect(screen.getByRole('status').textContent).not.toContain(code);
      expect(onActed).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it('any other refusal is said with its detail, and nothing is told acted', async () => {
    const call = vi.fn().mockRejectedValue(new ApiError(403, { ok: false, error: 'actor-not-entrusted', detail: 'only the operator' }));
    const onActed = vi.fn();
    render(<SwitchItemControls item={item('kit-gateway', 'shadow')} call={call} onActed={onActed} />);
    fireEvent.click(screen.getByRole('button', { name: /^Set to shadow/ }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(`${LANE_ARM_TEXT.refused} (only the operator)`));
    expect(onActed).not.toHaveBeenCalled();
  });

  it('"Not now" sends the decline, never the act, and onActed is told (review 4828 A)', async () => {
    const call = vi.fn();
    const decline = vi.fn().mockResolvedValue({ ok: true });
    const onActed = vi.fn();
    render(<SwitchItemControls item={item('kit-launch', 'live')} call={call} decline={decline} onActed={onActed} />);
    fireEvent.click(screen.getByRole('button', { name: ITEM_ACT_WORDS.notNow }));
    await waitFor(() => expect(onActed).toHaveBeenCalledTimes(1));
    expect(decline).toHaveBeenCalledWith(842);
    expect(call).not.toHaveBeenCalled();
  });

  it('a refused "Not now" says the ledger doors\' sentence; one with no answer says the item may or may not have closed', async () => {
    const onActed = vi.fn();
    render(<SwitchItemControls item={item('kit-launch', 'live')} call={vi.fn()} onActed={onActed}
      decline={vi.fn().mockRejectedValue(new ApiError(409, { ok: false, error: 'not-open', detail: 'item 842 is done, not open' }))} />);
    fireEvent.click(screen.getByRole('button', { name: ITEM_ACT_WORDS.notNow }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(LEDGER_REFUSAL_TEXT['not-open']));
    cleanup();
    render(<SwitchItemControls item={item('kit-launch', 'live')} call={vi.fn()} onActed={onActed} decline={vi.fn().mockRejectedValue(new Error('network'))} />);
    fireEvent.click(screen.getByRole('button', { name: ITEM_ACT_WORDS.notNow }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(SWITCH_ITEM_DECLINE_UNANSWERED));
    expect(onActed).not.toHaveBeenCalled();
  });

  it('a saved copy draws it disabled; a closed item or any other item draws nothing', () => {
    render(<SwitchItemControls item={item('kit-launch', 'live')} enabled={false} call={vi.fn()} />);
    expect((screen.getByRole('button', { name: /^Set live/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: ITEM_ACT_WORDS.notNow }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    const { container } = render(<SwitchItemControls item={item('kit-launch', 'live', { state: 'done' })} call={vi.fn()} />);
    expect(container.textContent).toBe('');
    expect(switchItemOf(itemView({ action: null }))).toBeNull();
    expect(carriesControls(item('kit-launch', 'live'), null)).toBe(true);
  });
});

describe('reading the tap\'s answer', () => {
  it('a confirm, a Shadow lanes refusal, the act\'s own refusal, and an answer that proves nothing', () => {
    expect(switchItemRefusal(new ApiError(409, confirmBody('kit-launch'))).kind).toBe('confirm');
    expect(switchItemRefusal(new ApiError(409, { ok: false, error: 'lane-gated', detail: 'not yet' }))).toEqual({ kind: 'refused', detail: 'not yet' });
    expect(switchItemRefusal(new ApiError(403, { ok: false, error: 'actor-not-entrusted', detail: 'only the operator' }))).toEqual({ kind: 'refused', detail: 'only the operator' });
    expect(switchItemRefusal(new ApiError(501, { ok: false, error: 'auth-off' }))).toEqual({ kind: 'gate', text: SWITCH_ITEM_GATE_TEXT['auth-off'] });
    expect(switchItemRefusal(new ApiError(502, null)).kind).toBe('unconfirmed');
    expect(switchItemRefusal(new Error('network')).kind).toBe('unconfirmed');
  });
});
