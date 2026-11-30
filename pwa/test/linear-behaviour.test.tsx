// Settings › Linear › Behaviour (D-9205): the one automatic-ticket switch, read from `GET /api/hierarchy` and written
// through `POST /api/hierarchy/auto-tickets`. Neutral fixtures only. (`hierarchy-item-words.test.ts` tests refusal
// sentences, not `hierarchyWords.ts`, so `autoTicketDefaultWords`' table is pinned here.)
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { HierarchyAnswer } from '../../shared/plan';
import { AUTO_TICKET_TEXT, autoTicketDefaultWords } from '../src/fleet/hierarchyWords';
import { api } from '../src/lib/api';
import { ApiError } from '../src/lib/apiError';
import { LinearBehaviour } from '../src/screens/settings/LinearBehaviour';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const answer = (autoTickets?: HierarchyAnswer['autoTickets']): HierarchyAnswer =>
  ({ ok: true, projects: [], coordinators: [], ...(autoTickets === undefined ? {} : { autoTickets }) });
const mount = async (a: HierarchyAnswer | Error): Promise<void> => {
  const read = vi.spyOn(api, 'hierarchy');
  if (a instanceof Error) read.mockRejectedValue(a); else read.mockResolvedValue(a);
  await act(async () => { render(<LinearBehaviour />); });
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
  it('shows On from the answer and a tap posts off', async () => {
    await mount(answer({ value: 'on', updatedAt: 1 }));
    expect(screen.getByRole('heading', { name: AUTO_TICKET_TEXT.heading })).toBeTruthy();
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    const save = vi.spyOn(api, 'saveAutoTickets').mockResolvedValue({ ok: true, autoTickets: { value: 'off', updatedAt: 2 } });
    fireEvent.click(toggle());
    await waitFor(() => expect(save).toHaveBeenCalledWith('off'));
    await waitFor(() => expect(screen.getByText(AUTO_TICKET_TEXT.off)).toBeTruthy());
  });

  it('is absent when the answer has no setting (an older server or an unreadable setting)', async () => {
    await mount(answer());
    expect(screen.queryByRole('heading', { name: AUTO_TICKET_TEXT.heading })).toBeNull();
    expect(screen.queryByText(AUTO_TICKET_TEXT.row)).toBeNull();
  });

  it('is absent when the read failed', async () => {
    await mount(new ApiError(404, { ok: false }));
    expect(screen.queryByText(AUTO_TICKET_TEXT.row)).toBeNull();
  });

  it('a refused save restores the previous value and says why', async () => {
    await mount(answer({ value: 'on', updatedAt: 1 }));
    vi.spyOn(api, 'saveAutoTickets').mockRejectedValue(new ApiError(409, { ok: false, error: 'write-refused' }));
    fireEvent.click(toggle());
    await waitFor(() => expect(screen.getByRole('status').textContent ?? '').not.toBe(''));
    expect(screen.getByText(AUTO_TICKET_TEXT.on)).toBeTruthy();
    expect(screen.queryByText(AUTO_TICKET_TEXT.off)).toBeNull();
  });
});
