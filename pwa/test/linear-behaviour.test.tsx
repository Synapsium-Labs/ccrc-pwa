// The Behaviour block (D-9205): the one automatic-ticket switch, handed its value by the Project linking card (which makes
// the one read of `GET /api/hierarchy`) and written through `POST /api/hierarchy/auto-tickets`. Neutral fixtures only.
// (`hierarchy-item-words.test.ts` tests refusal sentences, not `hierarchyWords.ts`, so `autoTicketDefaultWords`' table is
// pinned here.)
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AutoTicketChoice } from '../../shared/plan';
import { AUTO_TICKET_TEXT, autoTicketDefaultWords } from '../src/fleet/hierarchyWords';
import { api } from '../src/lib/api';
import { ApiError } from '../src/lib/apiError';
import { LinearBehaviour } from '../src/screens/settings/LinearBehaviour';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const mount = async (value: AutoTicketChoice, onSaved: () => void = () => {}): Promise<void> => {
  const read = vi.spyOn(api, 'hierarchy');
  await act(async () => { render(<LinearBehaviour value={value} onSaved={onSaved} />); });
  expect(read, 'the block makes no read of its own').not.toHaveBeenCalled();
};
const toggle = (): HTMLElement => screen.getByRole('checkbox', { name: AUTO_TICKET_TEXT.row });

describe('autoTicketDefaultWords', () => {
  it('says the global setting when it is known, and plain Default when it is not', () => {
    expect(autoTicketDefaultWords('on')).toBe('Default (On)');
    expect(autoTicketDefaultWords('off')).toBe('Default (Off)');
    expect(autoTicketDefaultWords(undefined)).toBe('Default');
  });
});

describe('the Behaviour block', () => {
  it('shows On from its value; a tap posts off, shows the answer and asks the card to read again', async () => {
    const onSaved = vi.fn();
    await mount('on', onSaved);
    expect(screen.getByRole('heading', { name: AUTO_TICKET_TEXT.heading })).toBeTruthy();
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    const save = vi.spyOn(api, 'saveAutoTickets').mockResolvedValue({ ok: true, autoTickets: { value: 'off', updatedAt: 2 } });
    fireEvent.click(toggle());
    await waitFor(() => expect(save).toHaveBeenCalledWith('off'));
    await waitFor(() => expect(screen.getByText(AUTO_TICKET_TEXT.off)).toBeTruthy());
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('follows a new value from the card', async () => {
    const view = render(<LinearBehaviour value="on" onSaved={() => {}} />);
    view.rerender(<LinearBehaviour value="off" onSaved={() => {}} />);
    await waitFor(() => expect(view.container.querySelector('[data-linear="behaviour-value"]')?.textContent).toBe(AUTO_TICKET_TEXT.off));
  });

  it('a refused save restores the previous value, says why and does not ask for a read', async () => {
    const onSaved = vi.fn();
    await mount('on', onSaved);
    vi.spyOn(api, 'saveAutoTickets').mockRejectedValue(new ApiError(409, { ok: false, error: 'write-refused' }));
    fireEvent.click(toggle());
    await waitFor(() => expect(screen.getByRole('status').textContent ?? '').not.toBe(''));
    expect(screen.getByText(AUTO_TICKET_TEXT.on)).toBeTruthy();
    expect(screen.queryByText(AUTO_TICKET_TEXT.off)).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
  });
});
