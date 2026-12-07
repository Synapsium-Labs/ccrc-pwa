// Programme limits (2026-12-07 spec §2.6): Advanced's mode row, off, shadow or on, with injected read and write.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProgrammeLimitsModeSection } from '../src/screens/ProgrammeLimitsModeSection';

afterEach(cleanup);

describe('ProgrammeLimitsModeSection', () => {
  it('shows the mode and posts {choice} when another is picked', async () => {
    const write = vi.fn(async (_c: string) => ({ ok: true, choice: 'on' }) as unknown);
    render(<ProgrammeLimitsModeSection read={async () => ({ ok: true, choice: 'shadow' })} write={write} pollMs={0} />);
    const shadow = await screen.findByRole('button', { name: 'Shadow' });
    expect(shadow).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'On' }));
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    expect(write).toHaveBeenCalledWith('on');
    await waitFor(() => expect(screen.getByRole('button', { name: 'On' })).toHaveAttribute('aria-pressed', 'true'));
  });

  it('a failed read says so, and its retry has its own name beside run-close\'s "Try again"', async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue({ ok: true, choice: 'off' });
    render(<ProgrammeLimitsModeSection read={read} pollMs={0} />);
    await screen.findByText('The limits mode could not be read.');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Read the mode again' }));
    expect(await screen.findByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  });
});
