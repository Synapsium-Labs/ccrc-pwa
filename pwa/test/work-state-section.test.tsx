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

  it('draws the phase reason in a quoted block under its own label, not on the facts line (fix round 1, F14)', async () => {
    spy(body({ reason: 'tests <i>first</i>' }));
    const { container } = render(<WorkStateSection sessionId="s1" mode="always" />);
    await screen.findByText('tests <i>first</i>');
    expect(screen.getByText('tests <i>first</i>').tagName).toBe('BLOCKQUOTE');
    // Review 5147 F6: the quote carries no marker nothing reads; the reason is found by its label and its text.
    expect(Object.keys(screen.getByText('tests <i>first</i>').dataset)).toEqual([]);
    expect(screen.getByText(W.reasonLabel)).toBeTruthy();
    expect(screen.getByText(/Phase: building/).textContent).not.toContain('tests');
    expect(container.querySelector('i')).toBeNull();
  });

  it('draws the thread note under "Next step", with what it waits on (F9)', async () => {
    spy({ ...(body() as object), thread: { kind: 'note', next: 'push the round', waitsOn: 'the ruling' } });
    render(<WorkStateSection sessionId="s1" mode="always" />);
    await screen.findByText(W.threadLabel);
    expect(screen.getByText('push the round (waits on the ruling)').tagName).toBe('BLOCKQUOTE');
  });

  describe('on the run page, only that run\'s state (fix round 1, F3)', () => {
    const onRun = (id: number | null, closed = false): unknown => ({ ...(body() as object), run: id === null ? null : { id, program: 'prog-a', wave: id - 400, closed } });
    it('a later run that has closed is not called the run the session works now (review 5147 F4)', async () => {
      spy(onRun(411, true));
      render(<WorkStateSection sessionId="s1" mode="always" runId={410} />);
      await screen.findByText('This session\'s latest run, run 411 (prog-a, wave 11), has closed, so its work state is not shown for run 410.');
      expect(screen.queryByText(/now works/)).toBeNull();
      expect(screen.queryByText('ship the card')).toBeNull();
    });
    it('the state of the page\'s own run is shown', async () => {
      spy(onRun(410));
      render(<WorkStateSection sessionId="s1" mode="always" runId={410} />);
      await screen.findByText('ship the card');
    });
    it('a later run\'s state is not shown as this run\'s: one line names the run the session works now', async () => {
      spy(onRun(411));
      render(<WorkStateSection sessionId="s1" mode="always" runId={410} />);
      await screen.findByText('This session now works run 411 (prog-a, wave 11), so its work state is not shown for run 410.');
      expect(screen.queryByText('ship the card')).toBeNull();
      expect(screen.queryByText(/Phase:/)).toBeNull();
    });
    it('a session with no run now says so, and shows no state', async () => {
      spy(onRun(null));
      render(<WorkStateSection sessionId="s1" mode="always" runId={410} />);
      await screen.findByText('This session works no run now, so its work state is not shown for run 410.');
      expect(screen.queryByText('ship the card')).toBeNull();
    });
  });

  it('counts unreadable entries, even with an otherwise empty state', async () => {
    spy(body({ ...emptyState, unreadable: 2 }));
    render(<WorkStateSection sessionId="s1" mode="quiet" />);
    await screen.findByText(unreadableLine(2));
    expect(screen.getByText(unreadableLine(2)).textContent).toBe('2 entries could not be read');
  });
});
