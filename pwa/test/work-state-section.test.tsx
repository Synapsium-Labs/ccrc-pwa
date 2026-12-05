// Collaboration section 3, Task 10: the console's work-state card. Every case spies `api.workState` and renders the section alone.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { api } from '../src/lib/api';
import { WorkStateSection } from '../src/session/WorkStateSection';
import { WORK_STATE_WORDS as W, unreadableLine } from '../src/session/workStateWords';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const body = (over: Record<string, unknown> = {}): unknown => ({
  sessionId: 's1', run: null, printable: true, thread: { kind: 'none' },
  state: {
    goal: 'ship the card', phase: 'building', reason: 'tests first', phaseAt: Date.now(),
    tried: [{ what: 'a regex', why: 'too slow', at: 1 }], artifacts: [{ label: 'PR', ref: '#4357', at: 2 }], updatedAt: 3, unreadable: 0,
    ...over,
  },
});
const emptyState = { goal: null, phase: null, reason: null, phaseAt: null, tried: [], artifacts: [], updatedAt: null, unreadable: 0 };
const spy = (b: unknown): void => { vi.spyOn(api, 'workState').mockResolvedValue(b); };

describe('the work-state card', () => {
  it('renders goal, phase, reason, tried and artifacts', async () => {
    spy(body());
    render(<WorkStateSection sessionId="s1" mode="always" />);
    await screen.findByText('ship the card');
    expect(screen.getByText(/Phase: building/)).toBeTruthy();
    expect(screen.getByText(/tests first/)).toBeTruthy();
    expect(screen.getByText(W.triedLabel)).toBeTruthy();
    expect(screen.getByText(/a regex — too slow/)).toBeTruthy();
    expect(screen.getByText('PR: #4357')).toBeTruthy();
    expect(screen.getByText(W.noteLabel)).toBeTruthy();
  });

  it('shows markup in a goal as text', async () => {
    spy(body({ goal: 'do <b>this</b>' }));
    const { container } = render(<WorkStateSection sessionId="s1" mode="always" />);
    await screen.findByText('do <b>this</b>');
    expect(container.querySelector('b')).toBeNull();
  });

  it('is quiet when the state is empty on the session page', async () => {
    const s = vi.spyOn(api, 'workState').mockResolvedValue(body(emptyState));
    const { container } = render(<WorkStateSection sessionId="s1" mode="quiet" />);
    await waitFor(() => expect(s).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).toBe('');
  });

  it('shows the empty line in always mode', async () => {
    spy(body(emptyState));
    render(<WorkStateSection sessionId="s1" mode="always" />);
    await screen.findByText(W.empty);
  });

  it('says a failed read failed, in both modes, never that there is no state', async () => {
    spy({ nonsense: true });
    render(<WorkStateSection sessionId="s1" mode="quiet" />);
    await screen.findByText(W.failed);
    expect(screen.queryByText(W.empty)).toBeNull();
  });

  it('says a rejected read failed', async () => {
    vi.spyOn(api, 'workState').mockRejectedValue(new Error('x'));
    render(<WorkStateSection sessionId="s1" mode="always" />);
    await screen.findByText(W.failed);
  });

  it('counts unreadable entries, even with an otherwise empty state', async () => {
    spy(body({ ...emptyState, unreadable: 2 }));
    render(<WorkStateSection sessionId="s1" mode="quiet" />);
    await screen.findByText(unreadableLine(2));
    expect(screen.getByText(unreadableLine(2)).textContent).toBe('2 entries could not be read');
  });
});
