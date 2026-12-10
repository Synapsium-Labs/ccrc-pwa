// The rollout switch (D-9223): "migrate the other teams automatically", drawn under the Behaviour block only when the hierarchy
// answer carries `rollout`, and the status sentence for every word, hold and pilot reason. Neutral fixtures: TEAMA, TEAMB.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PILOT_UNPROVEN_WHY, ROLLOUT_HOLDS, ROLLOUT_NEXT, ROLLOUT_WORDS, type RolloutStatus } from '../../shared/plan';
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
    vi.spyOn(api, 'saveRollout').mockRejectedValue(new ApiError(400, { ok: false, error: 'bad-request' }));
    fireEvent.click(toggle());
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('The server did not accept that request. Reload the page and try again.'));
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('says its status line under the switch', async () => {
    await mount('on', status({ word: 'migrating', hold: 'map-waiting', team: 'TEAMA' }));
    expect(screen.getByText(rolloutStatusLine(status({ word: 'migrating', hold: 'map-waiting', team: 'TEAMA' })))).toBeTruthy();
  });
});

describe('the status line', () => {
  const full = status({ team: 'TEAMA', next: 'approve', waitingOwner: ['TEAMC'], waitingShare: ['TEAMD'], unresolved: ['TEAME'] });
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
  // The exact sentence of every reason (plan P1), with the team the status names and without one.
  const P = 'The pilot is not proven: ';
  const NAMELESS: Record<(typeof PILOT_UNPROVEN_WHY)[number], string> = {
    'no-release-source': `${P}ccrc cannot read the repository it installs and updates from, so it cannot tell which project is its own.`,
    'no-own-project': `${P}no linked project is measured as ccrc's own repository.`,
    'own-route-unresolved': `${P}ccrc's own project is not routed to exactly one Linear team.`,
    contradictory: `${P}ccrc's own projects are routed to more than one team.`,
    'not-reshaped': `${P}The routed team has no migration yet. The pilot must be reshaped first.`,
    'home-mismatch': `${P}The routed team was reshaped only from another project, not from ccrc's own project.`,
    'home-unrecorded': `${P}a migration of the routed team does not record which project started it, so ccrc will not infer it.`,
    'history-contradicts': `${P}ccrc's own project was reshaped on a different team from the one it is linked to now.`,
    relinked: `${P}the pilot stays on its pinned team. ccrc's own project is now linked to another team, so the lane waits.`,
  };
  const NAMED: Record<(typeof PILOT_UNPROVEN_WHY)[number], string> = {
    ...NAMELESS,
    'not-reshaped': `${P}TEAMA has no migration yet. The pilot must be reshaped first.`,
    'home-mismatch': `${P}TEAMA was reshaped only from another project, not from ccrc's own project.`,
    'home-unrecorded': `${P}a migration of TEAMA does not record which project started it, so ccrc will not infer it.`,
    'history-contradicts': `${P}ccrc's own project was reshaped on a different team from the one it is linked to now (TEAMA).`,
    relinked: `${P}the pilot stays TEAMA (pinned). ccrc's own project is now linked to another team, so the lane waits.`,
  };
  it.each(PILOT_UNPROVEN_WHY)('the reason %s says exactly what P1 means, named and unnamed', (why) => {
    expect(rolloutStatusLine({ ...full, word: 'pilot-unproven', why, team: null })).toBe(NAMELESS[why]);
    expect(rolloutStatusLine({ ...full, word: 'pilot-unproven', why, team: 'TEAMA' })).toBe(NAMED[why]);
  });
  it('names the teams that wait, and the one up next', () => {
    expect(rolloutStatusLine({ ...full, word: 'waiting-owner' })).toContain('TEAMC');
    expect(rolloutStatusLine({ ...full, word: 'waiting-share' })).toContain('TEAMD');
    expect(rolloutStatusLine({ ...full, word: 'summarised', summaryItemId: 5 })).toContain('TEAME');
  });
  // Final review M2: a step is said in plain words, never as the raw step word.
  it.each(ROLLOUT_NEXT)('the next step %s is said in plain words', (next) => {
    for (const word of ['pilot-open', 'migrating'] as const) {
      const line = rolloutStatusLine({ ...full, word, next });
      expect(line).toMatch(/ Next: [a-z' -]+\.$/);
      expect(line).not.toContain(`${next} is next`);
    }
  });
  it('the exact sentences of the next step, the pilot adoption and the collecting and summarised lines', () => {
    expect(rolloutStatusLine({ ...full, word: 'pilot-open', next: 'adopt-pilot' })).toBe('The pilot on TEAMA is open. Next: adopting the pilot.');
    expect(rolloutStatusLine({ ...full, word: 'migrating', next: 'approve' })).toBe('Migrating TEAMA. Next: approving the map.');
    expect(rolloutStatusLine({ ...full, word: 'collecting', team: null })).toBe('Collecting the report of the migrated teams.');
    // Review fix round 1, F4: a summary status never says teams migrated; it is a point-in-time summary once one exists.
    expect(rolloutStatusLine({ ...full, word: 'summarised', unresolved: [], summaryItemId: null, next: 'summarise' })).toBe('Nothing more is left to start. Next: writing the summary.');
    expect(rolloutStatusLine({ ...full, word: 'summarised', unresolved: [], summaryItemId: 5, next: null })).toBe('The summary lists how each team stood when it was written.');
    expect(rolloutStatusLine({ ...full, word: 'summarised', unresolved: ['TEAME'], summaryItemId: 5, next: null }))
      .toBe('The summary lists how each team stood when it was written. TEAME still needs a decision from you.');
    expect(rolloutStatusLine({ ...full, word: 'summarised', unresolved: ['TEAME', 'TEAMF'], summaryItemId: 5, next: null }))
      .toBe('The summary lists how each team stood when it was written. TEAME, TEAMF still need a decision from you.');
    for (const summaryItemId of [null, 5]) for (const unresolved of [[], ['TEAME']]) {
      expect(rolloutStatusLine({ ...full, word: 'summarised', summaryItemId, unresolved })).not.toContain('migrated');
    }
  });
  it('complete says so, in the past tense: a later Put back does not unwrite the completion (review fix round 1, M2)', () => {
    expect(rolloutStatusLine({ ...full, word: 'complete' })).toBe('Every team was migrated when the rollout completed.');
    expect(rolloutStatusLine({ ...full, word: 'complete' })).not.toMatch(/\bis migrated\b/);
  });
});
