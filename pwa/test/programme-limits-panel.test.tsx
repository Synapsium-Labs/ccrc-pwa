// Programme limits (2026-12-07 spec §2.1): the programme's Limits panel, folded under the goals, with injected read and write.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_LIMITS } from '../../shared/programme-limits';
import { ProgrammeLimitsPanel } from '../src/ledgers/ProgrammeLimitsPanel';

afterEach(cleanup);

const counts = { 'review-ceiling': 0, 'review-extension-needed': 2, 'review-lift-retired': 0, 'follow-up-needs-run': 0, 'follow-up-epic': 0, 'epic-parallel-limit': 0 };
const VIEW = { ok: true, limits: { ...DEFAULT_LIMITS }, mode: 'shadow', isDefault: true, wouldLast7d: counts };

const mount = (write = vi.fn(async (_slug: string, _l: unknown) => ({ status: 200, body: VIEW as unknown }))) => {
  const read = vi.fn(async () => VIEW as unknown);
  render(<ProgrammeLimitsPanel slug="prog-a" read={read} write={write} />);
  fireEvent.click(screen.getByRole('button', { name: /limits/i }));
  return { read, write };
};

describe('ProgrammeLimitsPanel', () => {
  it('reads nothing until it is opened, then shows the defaults marked default, the mode and last week\'s counts', async () => {
    const read = vi.fn(async () => VIEW as unknown);
    render(<ProgrammeLimitsPanel slug="prog-a" read={read} />);
    expect(read).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /limits/i }));
    await screen.findByText('Review rounds before an extension');
    expect(read).toHaveBeenCalledWith('prog-a');
    expect(screen.getByText('default')).toBeInTheDocument();
    expect(screen.getByText(/Shadow/)).toBeInTheDocument();
    expect(screen.getByText(/2 times/)).toBeInTheDocument();
  });

  it('an edit posts exactly the five keys, once', async () => {
    const { write } = mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Review rounds at most'), { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    expect(write).toHaveBeenCalledWith('prog-a', { reviewSoft: 3, reviewHard: 6, parallelEpics: 3, idleWarnDays: 5, idleCloseDays: 7 });
    expect(Object.keys(write.mock.calls[0]![1] as object).sort()).toEqual(['idleCloseDays', 'idleWarnDays', 'parallelEpics', 'reviewHard', 'reviewSoft']);
  });

  it('a 400 shows the server\'s detail', async () => {
    mount(vi.fn(async () => ({ status: 400, body: { ok: false, error: 'bad-request', detail: 'reviewHard must be at least reviewSoft' } as unknown })));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('reviewHard must be at least reviewSoft')).toBeInTheDocument();
  });

  it('a 403 says only the operator can change limits', async () => {
    mount(vi.fn(async () => ({ status: 403, body: { ok: false, error: 'sign-in-unarmed' } as unknown })));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Only the operator can change limits')).toBeInTheDocument();
  });
});
