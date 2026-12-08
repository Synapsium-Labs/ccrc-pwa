// Landing order wave 5k, Task 7: `LandingLine` (`fleet/LandingLine.tsx`, L4), one project's line on its card: the block,
// the pause control, the sheet that outlives the block (F1), the re-read on each answer of the withdraw door (fix round 1,
// F1), and where focus goes (m7, R6). The doors are fakes passed as props; the card's section is a stand-in that holds the
// fallback ref.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within, type RenderResult } from '@testing-library/react';
import { useRef } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { ApiError } from '../src/lib/apiError';
import { resetLandingLineOpen } from '../src/fleet/foldState';
import { LandingLine, type LandingPauser } from '../src/fleet/LandingLine';
import type { LandingWithdrawer } from '../src/fleet/LandingWithdrawSheet';
import type { LandingCardState } from '../src/fleet/landingLineView';
import { LANDING_ROUTE_WORDS, LINE_TITLE, SHEET_DONE, SHEET_GONE, STALE_PREFIX } from '../src/fleet/landingWords';
import { E101, E104, NONE, P, deferred, e, lineView, onlyView, pausedEmpty, stateOf, withdrawn } from './landingLineFixture';

// Desktop polish wave 192: the block starts rolled up, and its open state is module state that outlives a case, so every
// case starts from a reload's state.
beforeEach(resetLandingLineOpen);
afterEach(cleanup);
const flush = async (): Promise<void> => { await act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); }); };
/** Wave 192: draw the card, then the one added tap that opens its block, so each case below reads today's open view. */
const renderOpen = (ui: ReactElement): RenderResult => {
  const r = render(ui);
  fireEvent.click(screen.getByRole('button', { name: LINE_TITLE }));
  return r;
};

function Card({ state, onReload, pause, withdraw, mine }: {
  state: LandingCardState; onReload?: () => void; pause?: LandingPauser; withdraw?: LandingWithdrawer; mine?: number | null;
}): ReactNode {
  const ref = useRef<HTMLElement>(null);
  return (
    <section ref={ref} tabIndex={-1} data-testid="card" aria-label="the card">
      <LandingLine project={P} state={state} onReload={onReload} focusFallback={ref} pause={pause} withdraw={withdraw} mine={mine} />
      <button type="button">elsewhere</button>
    </section>
  );
}
const region = (): HTMLElement => screen.getByRole('region', { name: `Landing line of ${P}` });
const pauseButton = (label: string): HTMLElement => screen.getByRole('button', { name: `${label} for ${P}` });
const withdrawButton = (pr: number): HTMLElement => screen.getByRole('button', { name: `Withdraw #${pr} from ${P}'s landing line` });
const never = (): Promise<never> => new Promise(() => {});
/** `lineView()` after a read without #104's row. */
const withoutRow = lineView({ entries: [e(101, { fixesMain: true }), e(102, { state: 'ejected', ejectionKind: 'new-head' }), e(107, { afterIds: [1003] }), e(109, { state: 'unknown' })] },
  { order: [E101, e(107, { afterIds: [1003] })] });
const confirm104 = (): void => { fireEvent.click(screen.getByRole('button', { name: 'Withdraw #104' })); };

describe('the block', () => {
  it('none renders nothing', () => {
    render(<Card state={NONE} />);
    expect(screen.queryByRole('region', { name: `Landing line of ${P}` })).toBeNull();
    expect(screen.getByTestId('card').querySelector('.landing-line')).toBeNull();
  });

  it('a line renders the named region, the status, each row, the chips, and a Withdraw on every row, the set-aside one too', () => {
    const view = lineView({ entries: [E101, e(102, { state: 'ejected', ejectionKind: 'new-head' }), E104, e(107, { afterIds: [1003] }), e(109, { state: 'unknown' }), e(110, { runId: null })] });
    renderOpen(<Card state={stateOf(view)} />);
    const r = region();
    expect(within(r).getByRole('status').textContent).toBe('Next to land: #101.');
    expect(within(r).getByText('Landing line')).toBeTruthy();
    const rows = [...r.querySelectorAll('.landing-line-row')].map((li) => li.querySelector('.landing-line-pr')!.textContent + ' ' + li.querySelector('.landing-line-role > span')!.textContent);
    expect(rows).toEqual([
      '#101 next to land', '#104 in line', '#107 waits on #103 (withdrawn)', '#102 sent back for a fix round (its head moved)',
      '#109 set aside: its record does not read as a current pin, so it is not in the order', '#110 in line']);
    const row = (pr: number): HTMLElement => withdrawButton(pr).closest('li')!;
    expect(within(row(101)).getByText('fixes main')).toBeTruthy();
    expect(within(row(110)).getByText('no run')).toBeTruthy();
    expect(within(row(104)).queryByText('fixes main')).toBeNull();
    for (const pr of [101, 104, 107, 102, 109, 110]) expect(withdrawButton(pr).textContent).toBe('Withdraw…');
    expect(pauseButton('Pause line').textContent).toBe('Pause line');
    expect(r.textContent).not.toContain(STALE_PREFIX);
  });

  it('a stale line shows the prefix and the failure under the status', () => {
    const prev = stateOf(lineView());
    const stale: LandingCardState = prev.kind === 'line'
      ? { ...prev, stale: { text: LANDING_ROUTE_WORDS['landing-fenced'].text, scope: 'box', outcomeUnknown: false } } : prev;
    renderOpen(<Card state={stale} />);
    expect(region().textContent).toContain(`Not read again: ${LANDING_ROUTE_WORDS['landing-fenced'].text}`);
  });

  it('with no onReload prop a tap and its answer do not throw (F12)', async () => {
    const pause = vi.fn<LandingPauser>(() => Promise.resolve({ ok: true, project: P, operatorPaused: true, changed: true, seq: 1 }));
    renderOpen(<Card state={stateOf(lineView())} pause={pause} />);
    fireEvent.click(pauseButton('Pause line'));
    await flush();
    expect(pause).toHaveBeenCalledTimes(1);
  });
});

describe('the pause control', () => {
  it('Pause sends true once, shows the busy label, re-reads on the answer, and keeps its label until a read changes it', async () => {
    const d = deferred<{ ok: true; project: string; operatorPaused: boolean; changed: boolean; seq: number | null }>();
    const pause = vi.fn<LandingPauser>(() => d.promise);
    const onReload = vi.fn();
    const { rerender } = renderOpen(<Card state={stateOf(lineView())} pause={pause} onReload={onReload} />);
    fireEvent.click(pauseButton('Pause line'));
    expect(pause.mock.calls).toEqual([[P, true]]);
    expect(pauseButton('Pausing…').textContent).toBe('Pausing…');
    fireEvent.click(pauseButton('Pausing…'));   // a second tap while busy sends nothing
    expect(pause).toHaveBeenCalledTimes(1);
    expect((pauseButton('Pausing…') as HTMLButtonElement).disabled).toBe(false);
    await act(async () => { d.resolve({ ok: true, project: P, operatorPaused: true, changed: true, seq: 3 }); });
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(pauseButton('Pause line').textContent).toBe('Pause line');
    rerender(<Card state={stateOf(lineView({ operatorPaused: true }, { paused: true, by: ['operator'], head: undefined } as never))} pause={pause} onReload={onReload} />);
    expect(pauseButton('Resume line').textContent).toBe('Resume line');
    fireEvent.click(pauseButton('Resume line'));
    expect(pause.mock.calls.at(-1)).toEqual([P, false]);
  });

  it('a refusal shows its sentence in an alert, never a changed label, and re-reads', async () => {
    const pause = vi.fn<LandingPauser>(() => Promise.reject(new ApiError(404, { ok: false, error: 'landing-project-unknown' })));
    const onReload = vi.fn();
    renderOpen(<Card state={stateOf(pausedEmpty())} pause={pause} onReload={onReload} />);
    fireEvent.click(pauseButton('Resume line'));
    await flush();
    expect(screen.getByRole('alert').textContent).toBe(LANDING_ROUTE_WORDS['landing-project-unknown'].text);
    expect(pauseButton('Resume line').textContent).toBe('Resume line');
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('unmounting before the answer lands calls nothing', async () => {
    const d = deferred<never>();
    const onReload = vi.fn();
    const { unmount } = renderOpen(<Card state={stateOf(lineView())} pause={() => d.promise} onReload={onReload} />);
    fireEvent.click(pauseButton('Pause line'));
    unmount();
    await act(async () => { d.reject(new Error('late')); });
    await flush();
    expect(onReload).not.toHaveBeenCalled();
  });
});

describe('the sheet outlives the line (F1)', () => {
  const one = onlyView([E104]);
  it('a withdrawal of the only entry: the sheet keeps its answer after the re-read empties the line; Done leaves nothing, focus on the card', async () => {
    const withdraw = vi.fn<LandingWithdrawer>(() => Promise.resolve(withdrawn(E104, [{ word: 'landing-withdrawn', entryId: 1004, kind: 'queued', toId: 'lane-a-project-a', mailId: 1, deliveryId: 2 }])));
    const onReload = vi.fn();
    const { rerender } = renderOpen(<Card state={stateOf(one)} withdraw={withdraw} onReload={onReload} />);
    fireEvent.click(withdrawButton(104));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw #104' }));
    await flush();
    expect(withdraw.mock.calls).toEqual([[P, 104, 1104]]);
    rerender(<Card state={NONE} withdraw={withdraw} onReload={onReload} />);
    const dialog = screen.getByRole('dialog', { name: 'Withdraw #104?' });
    expect(dialog.textContent).toContain(SHEET_DONE(104));
    expect(dialog.textContent).toContain('Told lane-a-project-a, its coordinator.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
    await flush();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('card').querySelector('.landing-line')).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('card'));
  });

  it('landing-entry-terminal on the only entry, then an empty read: the sentence and the gone line stay until closed, confirm off', async () => {
    const withdraw = vi.fn<LandingWithdrawer>(() => Promise.reject(new ApiError(409, { ok: false, error: 'landing-entry-terminal' })));
    const { rerender } = renderOpen(<Card state={stateOf(one)} withdraw={withdraw} onReload={() => {}} />);
    fireEvent.click(withdrawButton(104));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw #104' }));
    await flush();
    rerender(<Card state={NONE} withdraw={withdraw} onReload={() => {}} />);
    await flush();
    const dialog = screen.getByRole('dialog', { name: 'Withdraw #104?' });
    expect(within(dialog).getByRole('alert').textContent).toBe(LANDING_ROUTE_WORDS['landing-entry-terminal'].text);
    expect(dialog.textContent).toContain(SHEET_GONE(104));
    expect((within(dialog).getByRole('button', { name: 'Withdraw #104' }) as HTMLButtonElement).disabled).toBe(true);
    expect(dialog.textContent).not.toContain('Withdrawn:');
  });

  it('a refusal followed by an empty read keeps its sentence', async () => {
    const withdraw = vi.fn<LandingWithdrawer>(() => Promise.reject(new ApiError(409, { ok: false, error: 'landing-recovery-unresolved' })));
    const { rerender } = renderOpen(<Card state={stateOf(one)} withdraw={withdraw} onReload={() => {}} />);
    fireEvent.click(withdrawButton(104));
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw #104' }));
    await flush();
    rerender(<Card state={NONE} withdraw={withdraw} onReload={() => {}} />);
    await flush();
    expect(screen.getByRole('alert').textContent).toBe(LANDING_ROUTE_WORDS['landing-recovery-unresolved'].text);
  });
});

describe('focus on close (m7, R6)', () => {
  const open = (pr: number): void => { withdrawButton(pr).focus(); fireEvent.click(withdrawButton(pr)); };
  const cancel = async (): Promise<void> => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); await flush(); };

  it('Cancel with the row still drawn: its Withdraw', async () => {
    renderOpen(<Card state={stateOf(lineView())} withdraw={never} />);
    open(104);
    await cancel();
    expect(document.activeElement).toBe(withdrawButton(104));
  });
  it('Cancel with the row gone and the block drawn: the pause button', async () => {
    const { rerender } = renderOpen(<Card state={stateOf(lineView())} withdraw={never} />);
    open(104);
    rerender(<Card state={stateOf(withoutRow)} withdraw={never} />);
    await cancel();
    expect(document.activeElement).toBe(pauseButton('Pause line'));
  });
  it('Cancel with the block gone: the card', async () => {
    const { rerender } = renderOpen(<Card state={stateOf(lineView())} withdraw={never} />);
    open(104);
    rerender(<Card state={NONE} withdraw={never} />);
    await cancel();
    expect(document.activeElement).toBe(screen.getByTestId('card'));
  });
  it('Done after the re-read removed the row: the pause button', async () => {
    const { rerender } = renderOpen(<Card state={stateOf(lineView())} withdraw={() => Promise.resolve(withdrawn(E104))} onReload={() => {}} />);
    open(104);
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw #104' }));
    await flush();
    rerender(<Card state={stateOf(withoutRow)} withdraw={never} onReload={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await flush();
    expect(document.activeElement).toBe(pauseButton('Pause line'));
  });
  it('Done before the re-read lands: the pause button, and still the pause button once the re-read removes the row', async () => {
    const { rerender } = renderOpen(<Card state={stateOf(lineView())} withdraw={() => Promise.resolve(withdrawn(E104))} onReload={() => {}} />);
    open(104);
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw #104' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await flush();
    expect(document.activeElement).toBe(pauseButton('Pause line'));
    rerender(<Card state={stateOf(withoutRow)} withdraw={never} onReload={() => {}} />);
    await flush();
    expect(document.activeElement).toBe(pauseButton('Pause line'));
  });
});

describe('the re-read on each answer of the withdraw door is the line\'s (fix round 1, F1)', () => {
  const open = (pr: number): void => { withdrawButton(pr).focus(); fireEvent.click(withdrawButton(pr)); };

  it('with the sheet open: one re-read on the answer, and one on a refusal', async () => {
    const withdraw = vi.fn<LandingWithdrawer>()
      .mockImplementationOnce(() => Promise.resolve(withdrawn(E104)))
      .mockImplementationOnce(() => Promise.reject(new ApiError(409, { ok: false, error: 'landing-entry-moved' })));
    const onReload = vi.fn();
    renderOpen(<Card state={stateOf(lineView())} withdraw={withdraw} onReload={onReload} />);
    open(104);
    confirm104();
    await flush();
    expect(onReload).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await flush();
    open(104);
    confirm104();
    await flush();
    expect(screen.getByRole('alert').textContent).toBe(LANDING_ROUTE_WORDS['landing-entry-moved'].text);
    expect(onReload).toHaveBeenCalledTimes(2);
  });

  it('closed by Cancel while the door is in flight, then its answer: one re-read, nothing more drawn, and focus from the removed row to the pause button', async () => {
    const d = deferred<Awaited<ReturnType<LandingWithdrawer>>>();
    const onReload = vi.fn();
    const { rerender } = renderOpen(<Card state={stateOf(lineView())} withdraw={() => d.promise} onReload={onReload} />);
    open(104);
    confirm104();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await flush();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(withdrawButton(104));
    await act(async () => { d.resolve(withdrawn(E104)); });
    await flush();
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('card').textContent).not.toContain('Withdrawn:');
    rerender(<Card state={stateOf(withoutRow)} withdraw={() => d.promise} onReload={onReload} />);
    await flush();
    expect(document.activeElement).toBe(pauseButton('Pause line'));
  });

  it('closed by Escape while the door is in flight, then a refusal: one re-read, no alert, no sheet', async () => {
    const d = deferred<Awaited<ReturnType<LandingWithdrawer>>>();
    const onReload = vi.fn();
    renderOpen(<Card state={stateOf(lineView())} withdraw={() => d.promise} onReload={onReload} />);
    open(104);
    confirm104();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await flush();
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => { d.reject(new ApiError(409, { ok: false, error: 'landing-entry-moved' })); });
    await flush();
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each(['answer', 'refusal'] as const)('the line unmounted before the door\'s %s lands: no re-read (the generation ref; fix round 2, F1)', async (how) => {
    const d = deferred<Awaited<ReturnType<LandingWithdrawer>>>();
    const onReload = vi.fn();
    const withdraw = vi.fn<LandingWithdrawer>(() => d.promise);
    const { unmount } = renderOpen(<Card state={stateOf(lineView())} withdraw={withdraw} onReload={onReload} />);
    open(104);
    confirm104();
    // Wave 5m (review 3983, F2a): the door was called, so a "no re-read" below is the generation check's and not a door never reached.
    expect(withdraw).toHaveBeenCalledTimes(1);
    unmount();
    await act(async () => {
      if (how === 'answer') d.resolve(withdrawn(E104));
      else d.reject(new ApiError(409, { ok: false, error: 'landing-entry-moved' }));
    });
    await flush();
    expect(onReload).not.toHaveBeenCalled();
  });

  it('a sheet opened again before the earlier answer lands shows nothing of it, and its Cancel is a cancel', async () => {
    const d = deferred<Awaited<ReturnType<LandingWithdrawer>>>();
    const withdraw = vi.fn<LandingWithdrawer>().mockImplementationOnce(() => d.promise).mockImplementation(never);
    const onReload = vi.fn();
    renderOpen(<Card state={stateOf(lineView())} withdraw={withdraw} onReload={onReload} />);
    open(104);
    confirm104();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await flush();
    open(104);
    await act(async () => { d.resolve(withdrawn(E104)); });
    await flush();
    expect(onReload).toHaveBeenCalledTimes(1);
    const dialog = screen.getByRole('dialog', { name: 'Withdraw #104?' });
    expect(dialog.textContent).not.toContain('Withdrawn:');
    expect(within(dialog).getByRole('button', { name: 'Withdraw #104' })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await flush();
    expect(document.activeElement).toBe(withdrawButton(104));
  });
});

describe('the block removes itself (R6)', () => {
  it('Resume on a line with no entries, then an empty read: focus on the card', async () => {
    const pause = vi.fn<LandingPauser>(() => Promise.resolve({ ok: true, project: P, operatorPaused: false, changed: true, seq: 2 }));
    const { rerender } = renderOpen(<Card state={stateOf(pausedEmpty())} pause={pause} onReload={() => {}} />);
    pauseButton('Resume line').focus();
    fireEvent.click(pauseButton('Resume line'));
    await flush();
    rerender(<Card state={NONE} pause={pause} onReload={() => {}} />);
    await flush();
    expect(document.activeElement).toBe(screen.getByTestId('card'));
  });
  it('a blur to nowhere (the window lost focus) keeps the control, so the empty read still puts focus on the card (fix round 1, F3)', async () => {
    const { rerender } = renderOpen(<Card state={stateOf(pausedEmpty())} onReload={() => {}} />);
    pauseButton('Resume line').focus();
    fireEvent.blur(pauseButton('Resume line'), { relatedTarget: null });
    rerender(<Card state={NONE} onReload={() => {}} />);
    await flush();
    expect(document.activeElement).toBe(screen.getByTestId('card'));
  });
  it('focus on another element while the block still holds its record: a read that removes the held row moves no focus (fix round 2, F2)', async () => {
    const { rerender } = renderOpen(<Card state={stateOf(lineView())} onReload={() => {}} />);
    const elsewhere = screen.getByRole('button', { name: 'elsewhere' });
    elsewhere.focus();
    // The block records #104's Withdraw as its control (a focus event, as from script), and no blur to an element
    // outside the block follows, so the record stands while the page's focus sits on another element.
    fireEvent.focus(withdrawButton(104));
    expect(document.activeElement).toBe(elsewhere);
    rerender(<Card state={stateOf(withoutRow)} onReload={() => {}} />);
    await flush();
    expect(document.activeElement).toBe(elsewhere);
  });
  // Wave 5m (review 3983, F2b): the control of the case above. The same steps, but the page's focus is on the body, so
  // the removed row's control is taken as the one focus was on, and focus goes to the pause button. With no record the
  // effect returns early and focus stays on the body; the assertion before the re-render shows where focus stood.
  it('the same steps with the page\'s focus on the body: the block took its record from the focus event, and the read puts focus on the pause button', async () => {
    const { rerender } = renderOpen(<Card state={stateOf(lineView())} onReload={() => {}} />);
    const elsewhere = screen.getByRole('button', { name: 'elsewhere' });
    elsewhere.focus();
    fireEvent.focus(withdrawButton(104));
    elsewhere.blur();
    expect(document.activeElement).toBe(document.body);
    rerender(<Card state={stateOf(withoutRow)} onReload={() => {}} />);
    await flush();
    expect(document.activeElement).toBe(pauseButton('Pause line'));
  });
  // Wave 5m fix round 1 (review run 4030, F3): the other half of the control. The record is also NEEDED: with the page's
  // focus on the body and no focus event on any control of the block, the same read moves no focus.
  it('the page\'s focus on the body and no control recorded: a read that removes a row moves no focus', async () => {
    const { rerender } = renderOpen(<Card state={stateOf(lineView())} onReload={() => {}} />);
    const elsewhere = screen.getByRole('button', { name: 'elsewhere' });
    elsewhere.focus();
    elsewhere.blur();
    expect(document.activeElement).toBe(document.body);
    rerender(<Card state={stateOf(withoutRow)} onReload={() => {}} />);
    await flush();
    expect(document.activeElement).toBe(document.body);
  });
  it('the same empty read while focus is outside the block moves no focus', async () => {
    const { rerender } = renderOpen(<Card state={stateOf(pausedEmpty())} onReload={() => {}} />);
    pauseButton('Resume line').focus();
    const elsewhere = screen.getByRole('button', { name: 'elsewhere' });
    elsewhere.focus();
    rerender(<Card state={NONE} onReload={() => {}} />);
    await flush();
    expect(document.activeElement).toBe(elsewhere);
  });
});

describe('accessibility', () => {
  it('in the document: the title, the status, the stale sentence, the pause button, then the alert and the rows (section 11; fix round 1, F2)', async () => {
    const prev = stateOf(lineView());
    const stale: LandingCardState = prev.kind === 'line'
      ? { ...prev, stale: { text: LANDING_ROUTE_WORDS['landing-fenced'].text, scope: 'box', outcomeUnknown: false } } : prev;
    const pause = vi.fn<LandingPauser>(() => Promise.reject(new ApiError(404, { ok: false, error: 'landing-project-unknown' })));
    renderOpen(<Card state={stale} pause={pause} onReload={() => {}} />);
    fireEvent.click(pauseButton('Pause line'));
    await flush();
    // Wave 192: the pause button, the alert and the rows sit in the disclosed body, which draws no box (`display:
    // contents`), so the document order is read through it; the order asserted is unchanged.
    const kinds = [...region().children].flatMap((el) => (el.classList.contains('landing-line-body') ? [...el.children] : [el])).map((el) => (
      el.classList.contains('landing-line-title') ? 'title'
        : el.getAttribute('role') === 'status' ? 'status'
          : el.classList.contains('landing-line-stale') ? 'stale'
            : el === pauseButton('Pause line') ? 'pause'
              : el.getAttribute('role') === 'alert' ? 'alert'
                : el.classList.contains('landing-line-rows') ? 'rows' : el.outerHTML));
    expect(kinds).toEqual(['title', 'status', 'stale', 'pause', 'alert', 'rows']);
  });

  it('the region, the status, every control\'s name, and the sheet is a dialog named by its title', () => {
    renderOpen(<Card state={stateOf(lineView())} withdraw={never} />);
    expect(region().getAttribute('aria-label')).toBe(`Landing line of ${P}`);
    expect(within(region()).getByRole('status').getAttribute('aria-live')).toBe('polite');
    expect(pauseButton('Pause line')).toBeTruthy();
    fireEvent.click(withdrawButton(104));
    expect(screen.getByRole('dialog', { name: 'Withdraw #104?' })).toBeTruthy();
  });
});

// Desktop polish wave 216 (overview card, plan wave E1): `mine` names the open session's PR. Its row is marked and
// tagged, and the rolled-up summary reads its role first; no `mine`, or one not in the line, draws as before.
describe('the open session\'s PR (wave 216)', () => {
  const marked = (): string[] => [...region().querySelectorAll('[data-mine]')].map((el) => el.querySelector('.landing-line-pr')?.textContent ?? '');
  const summary = (): string | null | undefined => region().querySelector('.landing-line-summary')?.textContent;
  it('open: only the session\'s row carries data-mine, and it alone is tagged as this session', () => {
    renderOpen(<Card state={stateOf(lineView())} mine={104} />);
    expect(marked()).toEqual(['#104']);
    const row = withdrawButton(104).closest('li')!;
    expect(within(row).getByText('this session')).toBeTruthy();
    expect(within(withdrawButton(101).closest('li')!).queryByText('this session')).toBeNull();
  });
  it('rolled up: the summary reads the session\'s PR and its role first', () => {
    render(<Card state={stateOf(lineView())} mine={104} />);
    expect(summary()).toBe('This session\'s #104: in line. 5 in line: #101, #104, #107 (waiting on a withdrawn entry), #102 (sent back), #109 (set aside)');
  });
  it('no mine, a null mine, and a PR not in the line each draw as today: no mark, no tag, the plain summary', () => {
    for (const mine of [undefined, null, 999]) {
      const r = render(<Card state={stateOf(lineView())} mine={mine} />);
      expect(summary()).toBe('5 in line: #101, #104, #107 (waiting on a withdrawn entry), #102 (sent back), #109 (set aside)');
      fireEvent.click(screen.getByRole('button', { name: LINE_TITLE }));
      expect(marked()).toEqual([]);
      expect(within(region()).queryByText('this session')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: LINE_TITLE }));
      r.unmount();
    }
  });
});
