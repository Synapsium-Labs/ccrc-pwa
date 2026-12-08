// The programme screen's header (desktop polish wave 234; spec 2026-12-03 §2; plan section 3). It draws what it is handed: the
// counters (`programmeCounters`' answer), the picker's rows (`programmePickerRows`'), and the lifecycle door the row offers
// (`lifecycleOffer`). Each case hands it its own props and a fake state door. Neutral names only: the repository is public.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ApiError } from '../src/lib/apiError';
import { HEADER_TEXT, ProgrammeHeader, type ProgrammeHandOverCall, type ProgrammeStateCall } from '../src/ledgers/ProgrammeHeader';
import type { Counter, PickerRow } from '../src/ledgers/programmeHeadWords';
import { HAND_OVER_REFUSAL_TEXT, HAND_OVER_TEXT, PROGRAMME_STATE_REFUSAL_TEXT } from '../src/screens/programmeLifecycleWords';
import type { ProgrammeLifecycle } from '../../shared/programmeLifecycle';
import { boundCoordinatorOf } from '../src/screens/programmeLifecycleWords';

afterEach(() => { cleanup(); vi.restoreAllMocks(); history.replaceState(null, '', '/'); });

const COUNTERS: Counter[] = [
  { key: 'active', label: 'Active', value: '2 / 6', tone: 'neutral', tab: 'runs', title: "2 of this programme's runs are active; the fleet's cap is 6, with 4 active across the fleet" },
  { key: 'open', label: 'Open', value: '3', tone: 'neutral', tab: 'runs', title: null },
  { key: 'stalled', label: 'Stalled', value: '1', tone: 'danger', tab: 'runs', title: null },
  { key: 'waiting', label: 'Waiting', value: '2', tone: 'warning', tab: 'waiting', title: null },
];
const ROWS: PickerRow[] = [
  { slug: 'prog-a', title: 'Programme A', state: 'Active', current: true },
  { slug: 'prog-b', title: 'Programme B', state: 'Paused', current: false },
];
const stepUpDeps = {
  client: {
    stepUpStart: async () => ({ challengeB64url: 'AQID', rpId: 'box.example.invalid', allowCredentialIdsB64url: [] }),
    stepUpFinish: async () => { throw new Error('no passkey in this test'); },
    stepUpPassphrase: async () => ({ ok: true, stepUpFreshUntil: Date.now() + 300_000 }),
  } as never,
};

const SESSIONS = [
  { id: 'lane-b-project-a', bucket: 'working' as const, presence: 'alive' as const, project: 'project-a' },
  { id: 'lane-a-project-a', bucket: 'idle' as const, presence: 'asleep' as const, project: 'project-a' },
  { id: 'lane-c-project-a', bucket: 'dead' as const, presence: 'dead' as const, project: 'project-a' },
  { id: 'lane-d-project-a', bucket: 'archived' as const, presence: 'alive' as const, project: 'project-a' },
  { id: 'lane-e-project-b', bucket: 'idle' as const, presence: 'alive' as const, project: 'project-b' },
];

function draw(over: {
  lifecycle?: ProgrammeLifecycle | null; call?: ProgrammeStateCall; handOver?: ProgrammeHandOverCall; coordinator?: string | null; children?: ReactNode;
  project?: string | null;
} = {}) {
  const onOpenTab = vi.fn();
  const onRefresh = vi.fn();
  const onChanged = vi.fn();
  const call = over.call ?? vi.fn<ProgrammeStateCall>(async () => ({ ok: true }));
  const handOver = over.handOver ?? vi.fn<ProgrammeHandOverCall>(async () => ({ ok: true }));
  const view = render(
    <ProgrammeHeader slug="prog-a" title="Programme A" hue="none" counters={COUNTERS} pickerRows={ROWS}
      lifecycle={over.lifecycle === undefined ? 'active' : over.lifecycle} onOpenTab={onOpenTab} onRefresh={onRefresh} onChanged={onChanged}
      coordinator={over.coordinator === undefined ? 'lane-a-project-a' : over.coordinator} sessions={SESSIONS}
      project={over.project === undefined ? 'project-a' : over.project}
      back={<span>back</span>} call={call} handOver={handOver} stepUpDeps={stepUpDeps}>{over.children}</ProgrammeHeader>,
  );
  return { view, onOpenTab, onRefresh, onChanged, call, handOver };
}

describe('the name, the slug and the picker', () => {
  it('draws the title as the page heading, the slug and the state word', () => {
    const { view } = draw();
    expect(screen.getByRole('heading', { level: 1, name: 'Programme A' })).toBeTruthy();
    expect(view.container.querySelector('.ph-slug')?.textContent).toBe('prog-a');
    expect(view.container.querySelector('.ph-state')?.textContent).toBe('Active');
  });

  it('the picker lists every programme with its slug and state, the current one marked, and a pick moves the page', async () => {
    draw();
    fireEvent.click(screen.getByRole('button', { name: HEADER_TEXT.picker }));
    const links = await screen.findAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/programmes/prog-a', '/programmes/prog-b']);
    expect(links[0]!.getAttribute('aria-current')).toBe('page');
    expect(links[1]!.textContent).toBe('Programme Bprog-bPaused');
    fireEvent.click(links[1]!);
    expect(location.pathname).toBe('/programmes/prog-b');
  });
});

describe('the counters', () => {
  it('draws the four in order, each with its value, tone and hover, and a tap opens its tab', () => {
    const { view, onOpenTab } = draw();
    const pills = [...view.container.querySelectorAll<HTMLElement>('.ph-counter')];
    expect(pills.map((p) => p.textContent)).toEqual(['Active2 / 6', 'Open3', 'Stalled1', 'Waiting2']);
    expect(pills.map((p) => p.getAttribute('data-tone'))).toEqual(['neutral', 'neutral', 'danger', 'warning']);
    expect(pills[0]!.getAttribute('title')).toBe(COUNTERS[0]!.title);
    expect(pills[1]!.hasAttribute('title')).toBe(false);
    fireEvent.click(pills[2]!);
    fireEvent.click(pills[3]!);
    expect(onOpenTab.mock.calls).toEqual([['runs'], ['waiting']]);
  });

  it('Refresh asks the screen to re-read, and today\'s head facts sit under the counters', () => {
    const { view, onRefresh } = draw({ children: <p data-testid="facts">facts</p> });
    fireEvent.click(screen.getByRole('button', { name: HEADER_TEXT.refresh }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    const bar = view.container.querySelector('.ph-bar')!;
    expect(bar.compareDocumentPosition(screen.getByTestId('facts')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('Pause and Resume, through the lifecycle\'s state door', () => {
  it('no lifecycle on the row (an older server) draws no door, and no state word', () => {
    const { view } = draw({ lifecycle: null });
    expect(screen.queryByRole('button', { name: /^(Pause|Resume) programme/ })).toBeNull();
    expect(view.container.querySelector('.ph-state')).toBeNull();
  });

  it('an ended programme offers neither', () => {
    draw({ lifecycle: 'done' });
    expect(screen.queryByRole('button', { name: /^(Pause|Resume) programme/ })).toBeNull();
  });

  it('Pause asks the why, sends it through the door, and tells the screen; an empty why sends nothing', async () => {
    const { call, onChanged } = draw({ lifecycle: 'idle' });
    fireEvent.click(screen.getByRole('button', { name: 'Pause programme Programme A' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain(HEADER_TEXT.pauseTitle('Programme A'));
    const submit = within(dialog).getAllByRole('button', { name: HEADER_TEXT.pause }).at(-1)!;
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(HEADER_TEXT.why), { target: { value: '  waiting on a review  ' } });
    fireEvent.click(submit);
    await waitFor(() => expect(call).toHaveBeenCalledWith('prog-a', { edge: 'pause', why: 'waiting on a review' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  // Each refusal word the state door answers is said in the state door's own sentence (review 4952 F3), read back exactly.
  it.each(Object.entries(PROGRAMME_STATE_REFUSAL_TEXT))('a %s refusal to Pause is said in the sheet in its own sentence, and the screen is not told of a change', async (word, sentence) => {
    const call = vi.fn<ProgrammeStateCall>(async () => { throw new ApiError(409, { ok: false, error: word }); });
    const { onChanged } = draw({ lifecycle: 'active', call });
    fireEvent.click(screen.getByRole('button', { name: 'Pause programme Programme A' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(HEADER_TEXT.why), { target: { value: 'stop' } });
    fireEvent.click(within(dialog).getAllByRole('button', { name: HEADER_TEXT.pause }).at(-1)!);
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toBe(sentence);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('Resume refused while sign-in is off says so in the state door\'s sentence, not as a code', async () => {
    const call = vi.fn<ProgrammeStateCall>(async () => { throw new ApiError(409, { ok: false, error: 'auth-off' }); });
    draw({ lifecycle: 'paused', call });
    fireEvent.click(screen.getByRole('button', { name: 'Resume programme Programme A' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(HEADER_TEXT.why), { target: { value: 'go' } });
    await act(async () => { fireEvent.click(within(dialog).getAllByRole('button', { name: HEADER_TEXT.resume }).at(-1)!); });
    expect((await within(dialog).findByRole('alert')).textContent).toBe(PROGRAMME_STATE_REFUSAL_TEXT['auth-off']);
  });

  it('Resume on a paused programme goes through the step-up: a step-up-required refusal shows Confirm it\'s you, and nothing changes', async () => {
    const call = vi.fn<ProgrammeStateCall>(async () => { throw new ApiError(403, { ok: false, error: 'step-up-required' }); });
    const { onChanged } = draw({ lifecycle: 'paused', call });
    expect(screen.queryByRole('button', { name: 'Pause programme Programme A' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Resume programme Programme A' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(HEADER_TEXT.why), { target: { value: 'review landed' } });
    await act(async () => { fireEvent.click(within(dialog).getAllByRole('button', { name: HEADER_TEXT.resume }).at(-1)!); });
    await waitFor(() => expect(call).toHaveBeenCalledWith('prog-a', { edge: 'resume', why: 'review landed' }));
    expect(await within(dialog).findByText(`Changing ${HEADER_TEXT.stepUpSubject} needs a fresh check that it's you.`)).toBeTruthy();
    expect(dialog.querySelector('[data-step-up]')).not.toBeNull();
    expect(onChanged).not.toHaveBeenCalled();
  });
});

describe('Hand over, through the lifecycle\'s hand-over door (D-9495)', () => {
  const HAND_OVER_NAME = `${HAND_OVER_TEXT.button} programme Programme A`;
  const openSheet = async () => {
    fireEvent.click(screen.getByRole('button', { name: HAND_OVER_NAME }));
    const dialog = await screen.findByRole('dialog');
    return { dialog, select: within(dialog).getByLabelText(HAND_OVER_TEXT.to) as HTMLSelectElement };
  };
  const submitIn = (dialog: HTMLElement) => within(dialog).getAllByRole('button', { name: HAND_OVER_TEXT.button }).at(-1)! as HTMLButtonElement;

  it('is offered on a paused, active or unknown programme, never on an ended one or a row with no lifecycle', () => {
    for (const l of ['paused', 'active', 'unknown'] as const) {
      const { view } = draw({ lifecycle: l });
      expect(screen.queryByRole('button', { name: HAND_OVER_NAME }), l).not.toBeNull();
      view.unmount();
    }
    for (const l of ['done', 'abandoned', null] as const) {
      const { view } = draw({ lifecycle: l });
      expect(screen.queryByRole('button', { name: HAND_OVER_NAME }), String(l)).toBeNull();
      view.unmount();
    }
  });

  it('lists the sessions not dead and not archived, starts on the bound coordinator, and hands over to it with the why', async () => {
    const { handOver, onChanged } = draw();
    const { dialog, select } = await openSheet();
    expect([...select.options].map((o) => o.value)).toEqual(['', 'lane-a-project-a', 'lane-b-project-a']);
    expect(select.value).toBe('lane-a-project-a');
    expect(submitIn(dialog).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(HEADER_TEXT.why), { target: { value: '  renewed: bind its new conversation  ' } });
    await act(async () => { fireEvent.click(submitIn(dialog)); });
    await waitFor(() => expect(handOver).toHaveBeenCalledWith('prog-a', { session: 'lane-a-project-a', why: 'renewed: bind its new conversation' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('THE RENEWED CASE: a row the server sends with its line no-coordinator still starts the sheet on its bound session', async () => {
    // `GET /api/programmes`' row for a programme whose binding is on an earlier conversation of lane-a (D-9495, review A7).
    const row = { slug: 'prog-a', title: 'Programme A', lifecycle: 'idle', coordinatorLine: 'no-coordinator', coordinator: null,
      boundSession: 'lane-a-project-a' };
    const { handOver } = draw({ lifecycle: 'idle', coordinator: boundCoordinatorOf(row) });
    const { dialog, select } = await openSheet();
    expect(select.value).toBe('lane-a-project-a');
    fireEvent.change(within(dialog).getByLabelText(HEADER_TEXT.why), { target: { value: 'renewed' } });
    await act(async () => { fireEvent.click(submitIn(dialog)); });
    await waitFor(() => expect(handOver).toHaveBeenCalledWith('prog-a', { session: 'lane-a-project-a', why: 'renewed' }));
  });

  it('lists only the programme\'s project\'s sessions; with no project known, every live one', async () => {
    const { view } = draw();
    const { select } = await openSheet();
    expect([...select.options].map((o) => o.value)).not.toContain('lane-e-project-b');
    view.unmount();
    draw({ project: null });
    const again = await openSheet();
    expect([...again.select.options].map((o) => o.value)).toEqual(['', 'lane-a-project-a', 'lane-b-project-a', 'lane-e-project-b']);
  });

  it('a refusal naming its session (`by`) says it after the sentence', async () => {
    const handOver = vi.fn<ProgrammeHandOverCall>(async () => { throw new ApiError(409, { ok: false, error: 'owns-another-programme', by: 'prog-b' }); });
    draw({ handOver });
    const { dialog } = await openSheet();
    fireEvent.change(within(dialog).getByLabelText(HEADER_TEXT.why), { target: { value: 'renewed' } });
    await act(async () => { fireEvent.click(submitIn(dialog)); });
    expect((await within(dialog).findByRole('alert')).textContent).toBe(`${HAND_OVER_REFUSAL_TEXT['owns-another-programme']} — prog-b`);
  });

  it('a coordinator that is not listed (dead, or none) starts on no session, and nothing is sent until one is chosen', async () => {
    const { handOver } = draw({ coordinator: 'lane-c-project-a' });
    const { dialog, select } = await openSheet();
    expect(select.value).toBe('');
    fireEvent.change(within(dialog).getByLabelText(HEADER_TEXT.why), { target: { value: 'gone' } });
    expect(submitIn(dialog).disabled).toBe(true);
    fireEvent.change(select, { target: { value: 'lane-b-project-a' } });
    await act(async () => { fireEvent.click(submitIn(dialog)); });
    await waitFor(() => expect(handOver).toHaveBeenCalledWith('prog-a', { session: 'lane-b-project-a', why: 'gone' }));
  });

  it('a step-up-required refusal shows Confirm it\'s you in the hand-over\'s words, and nothing changes', async () => {
    const handOver = vi.fn<ProgrammeHandOverCall>(async () => { throw new ApiError(403, { ok: false, error: 'step-up-required' }); });
    const { onChanged } = draw({ handOver });
    const { dialog } = await openSheet();
    fireEvent.change(within(dialog).getByLabelText(HEADER_TEXT.why), { target: { value: 'renewed' } });
    await act(async () => { fireEvent.click(submitIn(dialog)); });
    expect(await within(dialog).findByText(`Changing ${HAND_OVER_TEXT.stepUpSubject} needs a fresh check that it's you.`)).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
  });

  // The door's own words ride `error`; the heir ladder's ride `refused`. Each is said in its own sentence, read back exactly.
  it.each([
    ['error', 'owns-another-programme'], ['error', 'registry-unmeasurable'], ['error', 'unknown-session'], ['error', 'auth-off'],
    ['refused', 'heir-is-a-worker'], ['refused', 'claimant-alive'], ['refused', 'project-mismatch'], ['error', 'programme-provisional'],
  ] as const)('a refusal under %s %s is said in the sheet in its own sentence, and the screen is not told of a change', async (key, word) => {
    const handOver = vi.fn<ProgrammeHandOverCall>(async () => { throw new ApiError(409, { ok: false, [key]: word }); });
    const { onChanged } = draw({ handOver });
    const { dialog } = await openSheet();
    fireEvent.change(within(dialog).getByLabelText(HEADER_TEXT.why), { target: { value: 'renewed' } });
    await act(async () => { fireEvent.click(submitIn(dialog)); });
    expect((await within(dialog).findByRole('alert')).textContent).toBe(HAND_OVER_REFUSAL_TEXT[word]);
    expect(onChanged).not.toHaveBeenCalled();
  });
});
