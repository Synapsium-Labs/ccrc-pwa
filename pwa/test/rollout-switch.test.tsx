// The rollout switch (D-9223): "migrate the other teams automatically", drawn under the Behaviour block only when the hierarchy
// answer carries `rollout`, and the status sentence for every word, hold and pilot reason. Neutral fixtures: TEAMA, TEAMB.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PILOT_UNPROVEN_WHY, ROLLOUT_HOLDS, ROLLOUT_WORDS, type RolloutStatus } from '../../shared/plan';
import { ROLLOUT_TEXT, rolloutStatusLine } from '../src/fleet/hierarchyWords';
import { api } from '../src/lib/api';
import { ApiError } from '../src/lib/apiError';
import { RolloutSwitch } from '../src/screens/settings/RolloutSwitch';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const status = (over: Partial<RolloutStatus> = {}): RolloutStatus => ({
  word: 'off', hold: null, why: null, team: null, next: null, waitingOwner: [], waitingShare: [], unresolved: [],
  summaryItemId: null, completedAt: null, ...over,
});
const mount = async (value: 'on' | 'off', s: RolloutStatus = status(), onSaved: () => void = () => {}): Promise<void> => {
  await act(async () => { render(<RolloutSwitch value={value} status={s} onSaved={onSaved} />); });
};
const toggle = (): HTMLElement => screen.getByRole('checkbox', { name: ROLLOUT_TEXT.row });

describe('the rollout switch', () => {
  it('shows its value; a tap posts the other one, shows the answer and asks the card to read again', async () => {
    const onSaved = vi.fn();
    await mount('off', status(), onSaved);
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    const save = vi.spyOn(api, 'saveRollout').mockResolvedValue({ ok: true, rollout: { value: 'on', updatedAt: 2 } });
    fireEvent.click(toggle());
    await waitFor(() => expect(save).toHaveBeenCalledWith('on'));
    await waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('true'));
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('a refused save keeps the old value, says why and does not ask for a read', async () => {
    const onSaved = vi.fn();
    await mount('off', status(), onSaved);
    vi.spyOn(api, 'saveRollout').mockRejectedValue(new ApiError(409, { ok: false, error: 'write-refused' }));
    fireEvent.click(toggle());
    await waitFor(() => expect(screen.getByRole('status').textContent ?? '').not.toBe(''));
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('says its status line under the switch', async () => {
    await mount('on', status({ word: 'migrating', hold: 'map-waiting', team: 'TEAMA' }));
    expect(screen.getByText(rolloutStatusLine(status({ word: 'migrating', hold: 'map-waiting', team: 'TEAMA' })))).toBeTruthy();
  });
});

describe('the status line', () => {
  const full = status({ team: 'TEAMA', next: 'TEAMB', waitingOwner: ['TEAMC'], waitingShare: ['TEAMD'], unresolved: ['TEAME'] });
  it('every word says one non-empty sentence, and the words are told apart', () => {
    const lines = ROLLOUT_WORDS.map((word) => rolloutStatusLine({ ...full, word }));
    for (const l of lines) expect(l.length).toBeGreaterThan(0);
    expect(new Set(lines).size).toBe(ROLLOUT_WORDS.length);
  });
  it('every hold of a migrating status says its own sentence naming the team', () => {
    const lines = ROLLOUT_HOLDS.map((hold) => rolloutStatusLine({ ...full, word: 'migrating', hold }));
    expect(new Set(lines).size).toBe(ROLLOUT_HOLDS.length);
    for (const l of lines) expect(l).toContain('TEAMA');
  });
  it('every pilot reason says its own sentence, relinked included', () => {
    const lines = PILOT_UNPROVEN_WHY.map((why) => rolloutStatusLine({ ...full, word: 'pilot-unproven', why }));
    expect(new Set(lines).size).toBe(PILOT_UNPROVEN_WHY.length);
    expect(rolloutStatusLine({ ...full, word: 'pilot-unproven', why: 'relinked' })).toMatch(/relink/i);
  });
  it('names the teams that wait, and the one up next', () => {
    expect(rolloutStatusLine({ ...full, word: 'waiting-owner' })).toContain('TEAMC');
    expect(rolloutStatusLine({ ...full, word: 'waiting-share' })).toContain('TEAMD');
    expect(rolloutStatusLine({ ...full, word: 'pilot-open' })).toContain('TEAMB');
    expect(rolloutStatusLine({ ...full, word: 'summarised' })).toContain('TEAME');
  });
  it('complete says so', () => {
    expect(rolloutStatusLine({ ...full, word: 'complete' })).toMatch(/every team|complete|all/i);
  });
});
