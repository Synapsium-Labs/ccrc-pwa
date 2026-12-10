// The overview card's Landing section (session overview card, plan wave E2; desktop polish wave 218; the coordinator's Q2
// ruling of wave 216): the session's project's landing line, drawn from the chrome's one poll (`chrome.landingLines`), with
// the session's own PR marked; nothing while the line is unread or has nothing to say. `useLandingLines` is mocked to
// answer fixed states, on `landing-line-hold.test.tsx`'s pattern, so the chrome provider is the real one and the states
// are the cases'.
//
// RED FIRST, and what each case catches:
//   a section that draws no line, or no pause control or withdraw door .......... "draws the line, its pause control and…"
//   the session's row not marked, or its PR not read first ...................... "the session's row is marked…"
//   a section drawn over an unread or an empty line, or outside a provider ....... "nothing for unread and for none…"
//   the section dropped when a re-read empties a line it drew (the ruling A) ...... "Done after the last entry is withdrawn…",
//                                                                                   "in the phone sheet, Done after the last…"
//   an emptied visit carried into another session's (fix round 1, A1) ............ "another session's visit starts fresh…",
//                                                                                   "a card re-pointed at another session…"
//   a reload of its own, or none, after a door answers, or a poll of its own ...... "a door's answer re-reads through the chrome…"
//   the slot left empty in the column, the float or the sheet, or out of place ... "<placement>: the section is drawn in the card…"
//   a section before the first fleet frame, with no row to read ................... "no row yet…"
//   the drawn-line fact held by the section, not the card's visit (round 1, F2) .. "<placement>: an emptied section is back…",
//                                                                                   "a crossing keeps it…"
//   the focus left on the page when an emptied line fills again (round 1, F1) ..... "<placement>: a line that fills again…"
//   a focus taken from elsewhere when it fills again ............................... "a line that fills again while the focus is elsewhere…"
// One read per project per poll with the left panel and the card both drawing the line is `landing-one-poll.test.tsx`'s.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useRef } from 'react';
import type { ReactNode } from 'react';
import type { UpdatesView } from '../../shared/api';
import { resetLandingLineOpen } from '../src/fleet/foldState';
import type { LandingCardState } from '../src/fleet/landingLineView';
import { LINE_TITLE, MARKER_EMPTY, SHEET_DONE, TAG_MINE } from '../src/fleet/landingWords';
import { LandingSection, useLandingVisit } from '../src/inspector/LandingSection';
import { OverviewCard } from '../src/inspector/OverviewCard';
import type { OverviewPlacement } from '../src/inspector/overviewPlacement';
import { useOverviewCommandTarget } from '../src/inspector/overviewTarget';
import { api } from '../src/lib/api';
import { resetAcks } from '../src/lib/seen';
import { createFleetStore } from '../src/stores/fleet';
import { fleetSession } from './fleetFixture';
import { renderFleet } from './fleetHost';
import { E101, E104, NONE, P, lineView, onlyView, pausedEmpty, stateOf, withdrawn } from './landingLineFixture';

const lines = vi.hoisted(() => ({
  states: new Map<string, unknown>() as ReadonlyMap<string, unknown>,
  reload: (): void => {},
  calls: 0,
  /** Calls made with `LandingSection` on the stack: a poll of the section's own (round 1, A3). */
  fromSection: 0,
}));
vi.mock('../src/fleet/useLandingLines', () => ({
  LANDING_LINE_POLL_MS: 60_000,
  useLandingLines: () => {
    lines.calls += 1;
    if (/\bLandingSection\b/.test(new Error().stack ?? '')) lines.fromSection += 1;
    return { states: lines.states, reload: lines.reload };
  },
}));

beforeEach(() => {
  resetLandingLineOpen();
  window.localStorage.clear();
  resetAcks();
  lines.states = new Map();
  lines.reload = (): void => {};
  lines.calls = 0;
  lines.fromSection = 0;
  vi.spyOn(api, 'updates').mockReturnValue(new Promise<UpdatesView>(() => {}));
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const flush = async (): Promise<void> => { await act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); }); };
const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
/** A stacked sheet's settle, following `sheet-stacked-focus.test.tsx`'s convention. */
const stackSettle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
const fleetStore = (): ReturnType<typeof createFleetStore> => createFleetStore({
  makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket,
});
const withLine = (state: LandingCardState): void => { lines.states = new Map<string, LandingCardState>([[P, state]]); };
const section = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-section="landing-line"]');
const region = (): HTMLElement => screen.getByRole('region', { name: `Landing line of ${P}` });
const openLine = (): void => { fireEvent.click(within(region()).getByRole('button', { name: LINE_TITLE })); };
const SESSION_A = 'lane-a-project-a-ws-a';
const SESSION_B = 'lane-a-project-a-ws-b';

/** The section as a card hands it: with the visit's holder, here for one session. */
function Section({ pr = null, session = SESSION_A }: { pr?: number | null; session?: string }): ReactNode {
  const visit = useLandingVisit(session);
  return <LandingSection project={P} pr={pr} visit={visit} />;
}

describe('the Landing section (wave 218, plan wave E2)', () => {
  it('draws the line, its pause control and its withdraw doors under the Landing heading', () => {
    withLine(stateOf(lineView()));
    renderFleet(<Section />, fleetStore());
    const s = section();
    expect(s, 'the section is drawn').not.toBeNull();
    expect(within(s!).getByRole('heading', { level: 2 }).textContent).toBe('Landing');
    expect(s!.contains(region()), 'the line is inside the section').toBe(true);
    expect(within(region()).getByRole('status').textContent).toBe('Next to land: #101.');
    openLine();
    expect(within(region()).getByRole('button', { name: `Pause line for ${P}` })).toBeTruthy();
    for (const pr of [101, 104]) {
      expect(within(region()).getByRole('button', { name: `Withdraw #${pr} from ${P}'s landing line` })).toBeTruthy();
    }
    fireEvent.click(within(region()).getByRole('button', { name: `Withdraw #104 from ${P}'s landing line` }));
    expect(screen.getByRole('dialog', { name: 'Withdraw #104?' }), 'the withdraw door opens its sheet').toBeTruthy();
  });

  it('the session\'s row is marked, and its PR is read out first while the line is rolled up', () => {
    withLine(stateOf(lineView()));
    renderFleet(<Section pr={104} />, fleetStore());
    expect(region().querySelector('.landing-line-summary')?.textContent).toMatch(/^This session's #104: in line\. /);
    openLine();
    const marked = [...region().querySelectorAll('[data-mine]')];
    expect(marked).toHaveLength(1);
    expect(marked[0]!.textContent).toContain('#104');
    expect(within(marked[0] as HTMLElement).getByText(TAG_MINE)).toBeTruthy();
  });

  it('nothing for unread and for none, and nothing outside a chrome provider', () => {
    const view = renderFleet(<Section pr={104} />, fleetStore());
    expect(section(), 'unread: no state for the project').toBeNull();
    withLine(NONE);
    view.rerender(<Section pr={104} />);
    expect(section(), 'none').toBeNull();
    lines.states = new Map<string, LandingCardState>([['project-b', stateOf(lineView())]]);
    view.rerender(<Section pr={104} />);
    expect(section(), 'another project\'s line').toBeNull();
    cleanup();
    withLine(stateOf(lineView()));
    render(<Section pr={104} />);
    expect(section(), 'no provider').toBeNull();
  });

  it('an operator pause on an empty line is drawn: its status and the control that resumes it', () => {
    withLine(stateOf(pausedEmpty()));
    renderFleet(<Section />, fleetStore());
    openLine();
    expect(within(region()).getByRole('button', { name: `Resume line for ${P}` })).toBeTruthy();
  });

  it('Done after the last entry is withdrawn: the section stays, says the line is empty, and holds the focus', async () => {
    withLine(stateOf(onlyView([E104])));
    vi.spyOn(api, 'landingWithdraw').mockResolvedValue(withdrawn(E104));
    const ui = (
      <section aria-label="the card">
        <Section pr={104} />
        <button type="button">elsewhere</button>
      </section>
    );
    const view = renderFleet(ui, fleetStore());
    openLine();
    const door = within(region()).getByRole('button', { name: `Withdraw #104 from ${P}'s landing line` });
    act(() => { door.focus(); });
    fireEvent.click(door);
    await settle();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Withdraw #104?' })).getByRole('button', { name: 'Withdraw #104' }));
    await flush();
    // The re-read answers no open entry.
    withLine(NONE);
    view.rerender(ui);
    expect(screen.getByRole('dialog', { name: 'Withdraw #104?' }).textContent, 'the withdraw sheet outlives the line').toContain(SHEET_DONE(104));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Withdraw #104?' })).getByRole('button', { name: 'Done' }));
    await settle();
    const s = section();
    expect(s, 'the section outlives the emptied line').not.toBeNull();
    expect(s!.textContent).toContain(MARKER_EMPTY);
    expect(s!.contains(document.activeElement), 'the focus is inside the section').toBe(true);
    expect(screen.queryByRole('region', { name: `Landing line of ${P}` })).toBeNull();
  });

  it('another session\'s visit starts fresh over an empty line, though the section is not remounted (round 1, A1)', () => {
    withLine(stateOf(onlyView([E104])));
    const view = renderFleet(<Section session={SESSION_A} />, fleetStore());
    withLine(NONE);
    view.rerender(<Section session={SESSION_A} />);
    expect(section()?.textContent, 'the visit that drew it says it emptied').toContain(MARKER_EMPTY);
    view.rerender(<Section session={SESSION_B} />);
    expect(section(), 'the next session\'s visit starts fresh').toBeNull();
  });

  it('a door\'s answer re-reads through the chrome\'s reload, and the section polls nothing of its own', async () => {
    const reload = vi.fn();
    lines.reload = reload;
    withLine(stateOf(onlyView([E101, E104])));
    const pause = vi.spyOn(api, 'landingPause').mockResolvedValue({ ok: true, project: P, paused: true, changed: true } as never);
    const view = renderFleet(<Section />, fleetStore());
    openLine();
    fireEvent.click(within(region()).getByRole('button', { name: `Pause line for ${P}` }));
    await flush();
    expect(pause).toHaveBeenCalledWith(P, true);
    expect(reload).toHaveBeenCalledTimes(1);
    // A poll's next state, as a tick brings it: the section draws it again (round 1, A3).
    withLine(stateOf(onlyView([E104])));
    view.rerender(<Section />);
    expect(within(region()).queryByRole('button', { name: `Withdraw #101 from ${P}'s landing line` }), 'the tick is drawn').toBeNull();
    expect(lines.calls, 'the chrome polled').toBeGreaterThan(0);
    expect(lines.fromSection, 'no render of the section called the poll hook, on mount or after the tick').toBe(0);
  });
});

// The card fills its slot with the section: in the column, the float and the phone sheet alike, between Programme and
// Tasks (spec 2026-11-29 §2.3, row 4b; the PR section that stood before it left the card in wave 232, §2.8). The test's own door runs the published target's toggle, as the header's
// Overview button and the handle do.
function Door(): ReactNode {
  const target = useOverviewCommandTarget();
  return <button type="button" data-testid="door" onClick={() => target?.toggle()}>door</button>;
}
function Card({ placement, pr = 104, id = SESSION_A }: { placement: OverviewPlacement; pr?: number | null; id?: string }): ReactNode {
  const chatRef = useRef<HTMLElement>(null);
  const row = fleetSession({
    id, wrapper: 'lane-a', home: 'lane-a', project: P, workspace: 'ws-a', name: 'ws-a', role: 'child',
    status: 'idle', bucket: 'idle', branch: 'ws/ws-a', pr: pr === null ? null : { number: pr, phase: 'open' } as never,
  });
  return (
    <>
      <Door />
      <main ref={chatRef} className="chat"><button type="button" className="overview-handle">handle</button></main>
      <OverviewCard
        inputs={{ session: row, status: null, statusUpdatedAt: null, onInterrupt: () => {}, onBack: () => {} }}
        placement={placement}
        chatRef={chatRef}
      />
    </>
  );
}
const toggleCard = async (): Promise<void> => { fireEvent.click(screen.getByTestId('door')); await stackSettle(); };

/** Withdraw the line's one entry from the card's section and press Done, the re-read answering an empty line: the focus is
 *  left on the section's empty-line sentence. The card is open at `placement` when it returns. */
async function emptyByDone(placement: OverviewPlacement): Promise<ReturnType<typeof renderFleet>> {
  withLine(stateOf(onlyView([E104])));
  vi.spyOn(api, 'landingWithdraw').mockResolvedValue(withdrawn(E104));
  const view = renderFleet(<Card placement={placement} />, fleetStore());
  if (placement !== 'column') await toggleCard();
  openLine();
  const door = within(region()).getByRole('button', { name: `Withdraw #104 from ${P}'s landing line` });
  act(() => { door.focus(); });
  fireEvent.click(door);
  await stackSettle();
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Withdraw #104?' })).getByRole('button', { name: 'Withdraw #104' }));
  await flush();
  withLine(NONE);
  view.rerender(<Card placement={placement} />);
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Withdraw #104?' })).getByRole('button', { name: 'Done' }));
  await stackSettle();
  return view;
}

describe('the card fills its Landing slot (wave 218)', () => {
  it.each(['column', 'float', 'sheet'] as const)('%s: the section is drawn in the card, with the session\'s PR marked', (placement) => {
    withLine(stateOf(lineView()));
    renderFleet(<Card placement={placement} />, fleetStore());
    if (placement !== 'column') fireEvent.click(screen.getByTestId('door'));
    const card = document.getElementById('overview');
    expect(card, 'the card is drawn open').not.toBeNull();
    const s = card!.querySelector<HTMLElement>('[data-section="landing-line"]');
    expect(s, 'the Landing section is in the card').not.toBeNull();
    const order = [...card!.querySelectorAll<HTMLElement>('[data-section]')].map((el) => el.dataset.section);
    const at = order.indexOf('landing-line');
    expect(order.slice(at + 1).every((id) => !['overview', 'session', 'programme'].includes(id ?? '')), 'after Programme')
      .toBe(true);
    expect(order, 'no PR section (wave 232)').not.toContain('pr');
    expect(order.slice(0, at).every((id) => !['tasks', 'mail', 'helpers', 'routing', 'lane'].includes(id ?? '')), 'before Tasks')
      .toBe(true);
    openLine();
    expect(region().querySelector('[data-mine]')?.textContent).toContain('#104');
  });

  it('in the phone sheet, Done after the last withdraw keeps the focus inside the sheet, in the section', async () => {
    await emptyByDone('sheet');
    const sheet = screen.getByRole('dialog', { name: 'Overview' });
    const s = section();
    expect(s !== null && sheet.contains(s), 'the section is still in the sheet').toBe(true);
    expect(s!.textContent).toContain(MARKER_EMPTY);
    expect(s!.contains(document.activeElement), 'the focus is inside the section, inside the sheet').toBe(true);
  });

  it('no row yet (before the first fleet frame): no section, and the rest of the card draws', () => {
    withLine(stateOf(lineView()));
    function NoRow(): ReactNode {
      const chatRef = useRef<HTMLElement>(null);
      return (
        <>
          <main ref={chatRef} className="chat" />
          <OverviewCard
            inputs={{ session: null, status: null, statusUpdatedAt: null, onInterrupt: () => {}, onBack: () => {},
              fallback: { title: P, wrapper: 'lane-a' } }}
            placement="column"
            chatRef={chatRef}
          />
        </>
      );
    }
    renderFleet(<NoRow />, fleetStore());
    expect(document.getElementById('overview')).not.toBeNull();
    expect(section()).toBeNull();
  });
});

// Fix round 1 of wave 218 (review 4566, the coordinator's rulings). F2: the ruling A is per visit, so the card holds the
// "has drawn a line" fact; a fold, a closed float or sheet and a crossing, which each unmount the section, keep it, and
// another session's card starts without it. F1: a line that fills again while the focus is on the empty-line sentence
// takes the focus to its disclosure, never the page or the sheet's panel.
describe('the card\'s visit holds the Landing section (wave 218, fix round 1)', () => {
  it.each(['column', 'float', 'sheet'] as const)('%s: an emptied section is back, saying so, after the card is closed and opened again', async (placement) => {
    const view = await emptyByDone(placement);
    expect(section()?.textContent, 'emptied, before the close').toContain(MARKER_EMPTY);
    await toggleCard();
    expect(section(), 'the card is closed (folded to the rail at a desk), and the section with it').toBeNull();
    await toggleCard();
    expect(section()?.textContent, 'the section is back with its sentence').toContain(MARKER_EMPTY);
    view.rerender(<Card placement={placement} />);
    expect(section()?.textContent, 'and stays on the next render').toContain(MARKER_EMPTY);
  });

  it('a crossing keeps it: from the column to the float and back', async () => {
    const view = await emptyByDone('column');
    view.rerender(<Card placement="float" />);
    await toggleCard();
    expect(section()?.textContent, 'in the float').toContain(MARKER_EMPTY);
    view.rerender(<Card placement="column" />);
    expect(section()?.textContent, 'back in the column').toContain(MARKER_EMPTY);
  });

  it('a card re-pointed at another session, with no remount, starts its section fresh (round 1, A1)', async () => {
    const view = await emptyByDone('column');
    expect(section()?.textContent).toContain(MARKER_EMPTY);
    view.rerender(<Card placement="column" id={SESSION_B} />);
    expect(document.getElementById('overview'), 'the same card, still drawn').not.toBeNull();
    expect(section(), 'the next session\'s section draws nothing over the empty line').toBeNull();
  });

  it.each(['column', 'sheet'] as const)('%s: a line that fills again while the focus is on the empty-line sentence takes the focus to its disclosure', async (placement) => {
    const view = await emptyByDone(placement);
    const sentence = section()!.querySelector<HTMLElement>('.landing-marker-empty');
    expect(document.activeElement, 'the focus rests on the empty-line sentence').toBe(sentence);
    withLine(stateOf(onlyView([E101])));
    view.rerender(<Card placement={placement} />);
    await stackSettle();
    const disclosure = within(region()).getByRole('button', { name: LINE_TITLE });
    expect(document.activeElement, 'the focus is on the line\'s disclosure').toBe(disclosure);
    if (placement === 'sheet') expect(screen.getByRole('dialog', { name: 'Overview' }).contains(disclosure)).toBe(true);
  });

  it.each(['straight', 'after a blur to nowhere'] as const)('a line that fills again while the focus is elsewhere leaves the focus where it is (moved %s)', async (how) => {
    const view = await emptyByDone('column');
    const elsewhere = screen.getByTestId('door');
    // A blur to nowhere keeps the sentence's record (as a removal does); the focus then lands elsewhere without it.
    if (how !== 'straight') act(() => { section()!.querySelector<HTMLElement>('.landing-marker-empty')!.blur(); });
    act(() => { elsewhere.focus(); });
    withLine(stateOf(onlyView([E101])));
    view.rerender(<Card placement="column" />);
    expect(document.activeElement).toBe(elsewhere);
  });
});
