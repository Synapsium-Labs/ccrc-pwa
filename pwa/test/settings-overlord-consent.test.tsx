// Settings › The Overlord › Its session: the consent row and Start now (auto-start PR 4, Task 11; spec §3.2.1 C84, D-9292). The row
// "Start the Overlord by itself" shows the word, class, set and lanes; turning it on opens the confirm in the card under the
// section's one step-up; turning it off posts `off` with none; an unmeasured consent offers no switch. Start reads "Start now",
// says it also turns the consent on, lists each lane not yet live in one box (ticked by default), and its body carries `lanes`.
// Neutral names only: the repository is public.
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { RosterWire } from '../../shared/api';
import { CONSENT_LANES, type ConsentAnswer } from '../../shared/overlord-consent';
import type { DesignationView } from '../../shared/overlord-designation';
import { ApiError, api } from '../src/lib/api';
import { navigate } from '../src/lib/router';
import { CONSENT_CONFIRM_WORDS as CW, CONSENT_LANE_EFFECT, CONSENT_ROW_WORDS } from '../src/overlord/consentWords';
import { BODY_WORDS } from '../src/overlord/placeWords';
import type { ReadState } from '../src/overlord/readState';
import { OverlordSection } from '../src/screens/settings/OverlordSection';
import { useFleetStore } from '../src/stores/fleet';
import { useOverlordStore } from '../src/stores/overlord';
import { TEST_ROSTER } from './rosterFixture';

vi.mock('../src/lib/witness', async (orig) => ({ ...(await orig<typeof import('../src/lib/witness')>()), nudgeWitness: vi.fn() }));

const AT = 1_700_000_000_000;
const POOLS = { pools: ['pool-a', 'pool-b'], untagged: false };
const VALUES = { model: 'opus', accountPools: POOLS, lanes: ['continuity'] } as const;
const consentOf = (read: ConsentAnswer['read']): ConsentAnswer =>
  ({ read, proposal: { model: 'opus', accountPools: POOLS }, startsWith: { model: 'opus', accountPools: POOLS, from: 'proposal' } });
const ON = consentOf({ word: 'on', values: VALUES, tryAgainPending: false });
const OFF = consentOf({ word: 'off', values: VALUES });
const NEVER = consentOf({ word: 'unconfirmed', why: 'never' });
const UNMEASURED = consentOf({ word: 'unmeasured', detail: 'the consent store could not be opened' });
const NONE: ReadState<DesignationView | null> = { state: 'answered', value: null, at: AT };
const ROSTER: RosterWire[] = [
  { ...TEST_ROSTER[0]!, id: 'lane-a', label: 'Lane A', pool: 'pool-a' },
  { ...TEST_ROSTER[1]!, id: 'lane-b', label: 'Lane B', pool: 'pool-b' },
];
const laneRow = (lane: string, live: boolean) => ({ lane, stored: live ? 'live' : 'shadow', detail: null, live, updatedAt: null, imported: null, marker: null });
const arm = (live: readonly string[] = []) => ({
  lanes: CONSENT_LANES.map((l) => laneRow(l, live.includes(l))),
  quizBaseline: { baseline: { state: 'not-yet' }, pending: { ok: true, runs: [] }, unattended: { state: 'none' } },
});
const stepUpRequired = (): ApiError => new ApiError(403, { ok: false, error: 'step-up-required' });

let refresh: Mock<() => Promise<void>>;
let laneArm: ReturnType<typeof vi.spyOn>;
let autoStart: ReturnType<typeof vi.spyOn>;
const stepClient = () => ({
  stepUpStart: vi.fn().mockResolvedValue({ allowCredentialIdsB64url: [] }),
  stepUpFinish: vi.fn(),
  stepUpPassphrase: vi.fn().mockResolvedValue({ stepUpFreshUntil: Date.now() + 300_000 }),
});
let client: ReturnType<typeof stepClient>;

async function show(consent: ConsentAnswer | undefined, designation = NONE): Promise<void> {
  act(() => useOverlordStore.setState({ caps: { state: 'answered', value: ['overlord-v1'], at: AT }, designation, consent, refresh }));
  render(<OverlordSection stepUpDeps={{ client }} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const card = (): HTMLElement => document.querySelector<HTMLElement>('[data-settings-card="session"]')!;
const row = (): HTMLElement | null => card().querySelector<HTMLElement>('[data-settings-consent-row]');
const start = (): HTMLElement => within(card()).getByRole('button', { name: 'Start now' });

beforeEach(() => {
  refresh = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  client = stepClient();
  laneArm = vi.spyOn(api, 'laneArm').mockResolvedValue(arm() as never);
  autoStart = vi.spyOn(api, 'overlordAutoStart').mockResolvedValue({ ok: true });
  vi.spyOn(api, 'renewalBackstop').mockResolvedValue({ ok: true, hour: 4, zone: 'UTC', isDefault: true, setAt: null });
  vi.spyOn(api, 'responseRetention').mockResolvedValue({ ok: true, days: 30, min: 7, max: 90, default: 30 });
  vi.spyOn(api, 'accountHolds').mockResolvedValue({ ok: true, holds: [] });
  vi.spyOn(api, 'decisionModel').mockResolvedValue({ absent: true });
  vi.spyOn(api, 'privateNameList').mockResolvedValue({ absent: true });
  act(() => {
    useFleetStore.setState({ roster: ROSTER, accountsHeard: true, refreshAccounts: vi.fn().mockResolvedValue('ok') });
    useOverlordStore.setState({ readiness: { state: 'loading' }, ladder: { state: 'loading' } });
    navigate('/settings/overlord');
  });
});
afterEach(() => { cleanup(); act(() => useOverlordStore.setState({ consent: undefined })); vi.restoreAllMocks(); });

describe('the row', () => {
  it('shows the word, the class, the set and the lanes the record holds', async () => {
    await show(ON);
    expect(row()?.getAttribute('data-settings-consent-row')).toBe('on');
    expect(row()?.textContent).toContain(`${CW.title}: ${CONSENT_ROW_WORDS.on}`);
    expect(row()?.querySelector('[data-settings-consent-values]')?.textContent).toBe('opus; pool-a, pool-b; lanes set live: continuity');
  });

  it('is not drawn where the server serves no consent, and reads no Shadow lanes card', async () => {
    await show(undefined);
    expect(row()).toBeNull();
    expect(laneArm).not.toHaveBeenCalled();
  });

  it('an unmeasured consent shows the reader\'s detail and offers no switch', async () => {
    await show(UNMEASURED);
    expect(row()?.querySelector('[data-settings-consent-detail]')?.textContent).toBe('the consent store could not be opened');
    expect(row()?.querySelector('[data-consent-switch]')).toBeNull();
  });
});

describe('turning it on', () => {
  it('opens the confirm in the card; Confirm posts on through the section\'s step-up and reads the designation again', async () => {
    await show(OFF);
    fireEvent.click(within(row()!).getByRole('button', { name: 'Turn on' }));
    const confirm = card().querySelector('[data-consent-confirm]')!;
    expect(confirm).not.toBeNull();
    await waitFor(() => expect(confirm.querySelector('[data-consent-baseline-wait]')).not.toBeNull());
    fireEvent.click(within(confirm as HTMLElement).getByRole('button', { name: CW.confirm }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(autoStart.mock.calls).toEqual([[{ state: 'on', model: 'opus', accountPools: POOLS, lanes: ['anchor-slot', 'continuity', 'launch-profile'] }]]);
    expect(card().querySelector('[data-consent-confirm]')).toBeNull();
  });

  it('the opened confirm sits an h4 under the card\'s h3, and Cancel closes it without posting', async () => {
    await show(NEVER);
    fireEvent.click(within(row()!).getByRole('button', { name: 'Turn on' }));
    const confirm = card().querySelector<HTMLElement>('[data-consent-confirm]')!;
    expect(within(confirm).getByRole('heading', { name: CW.title, level: 4 })).toBeTruthy();
    fireEvent.click(within(card()).getByRole('button', { name: CW.cancel }));
    expect(card().querySelector('[data-consent-confirm]')).toBeNull();
    expect(autoStart).not.toHaveBeenCalled();
    expect(within(row()!).getByRole('button', { name: 'Turn on' })).toBeTruthy();
  });

  it('from an off consent, "Not by itself" is not offered (it would post off again)', async () => {
    await show(OFF);
    fireEvent.click(within(row()!).getByRole('button', { name: 'Turn on' }));
    expect(within(card()).queryByRole('button', { name: CW.notByItself })).toBeNull();
    expect(within(card()).getByRole('button', { name: CW.confirm })).toBeTruthy();
  });

  it('a step-up-required refusal draws ONE Confirm it\'s you, in this card, from the section\'s handle', async () => {
    autoStart.mockRejectedValueOnce(stepUpRequired()).mockResolvedValue({ ok: true });
    await show(OFF);
    fireEvent.click(within(row()!).getByRole('button', { name: 'Turn on' }));
    fireEvent.click(screen.getByRole('button', { name: CW.confirm }));
    await waitFor(() => expect(card().querySelector('[data-step-up]')).not.toBeNull());
    expect(document.querySelectorAll('[data-step-up]')).toHaveLength(1);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('turning it off', () => {
  it('posts off with no step-up and reads the designation again', async () => {
    await show(ON);
    fireEvent.click(within(row()!).getByRole('button', { name: 'Turn off' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(autoStart.mock.calls).toEqual([[{ state: 'off' }]]);
    expect(client.stepUpStart).not.toHaveBeenCalled();
    expect(document.querySelector('[data-step-up]')).toBeNull();
  });

  it('asks no step-up even if the door were to answer step-up-required: it is said as a refusal, and no step is drawn', async () => {
    autoStart.mockRejectedValue(stepUpRequired());
    await show(ON);
    fireEvent.click(within(row()!).getByRole('button', { name: 'Turn off' }));
    await waitFor(() => expect(row()?.querySelector('[data-settings-consent-refusal]')?.textContent).toBe('Refused: step-up-required'));
    expect(document.querySelector('[data-step-up]')).toBeNull();
  });

  it('an auth-off refusal links Settings › Security', async () => {
    autoStart.mockRejectedValue(new ApiError(501, { ok: false, error: 'auth-off' }));
    await show(ON);
    fireEvent.click(within(row()!).getByRole('button', { name: 'Turn off' }));
    await waitFor(() => expect(row()?.querySelector('[data-settings-consent-refusal]')).not.toBeNull());
    const refusal = row()!.querySelector<HTMLElement>('[data-settings-consent-refusal]')!;
    expect(refusal.textContent).toContain('sign-in is off');
    expect(within(refusal).getByRole('link', { name: 'Settings › Security' }).getAttribute('href')).toBe('/settings/security');
  });

  it('a read word this build does not know draws no row and does not throw', async () => {
    await show({ read: { word: 'paused' }, proposal: null, startsWith: null } as never);
    expect(row()).toBeNull();
  });

  it('a refusal is said in words and nothing is read again', async () => {
    autoStart.mockRejectedValue(new ApiError(400, { ok: false, error: 'bad-request' }));
    await show(ON);
    fireEvent.click(within(row()!).getByRole('button', { name: 'Turn off' }));
    await waitFor(() => expect(row()?.querySelector('[data-settings-consent-refusal]')?.textContent).toBe('Refused: bad-request'));
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('Start now', () => {
  it('reads "Start now", says it also turns the consent on, and lists each lane not yet live with its effect, in one box ticked by default', async () => {
    await show(NEVER);
    expect(card().textContent).toContain('Starting now also turns on "Start the Overlord by itself".');
    const lanes = [...card().querySelectorAll('[data-overlord-start-form] [data-consent-lane]')].map((e) => e.getAttribute('data-consent-lane'));
    expect(lanes).toEqual([...CONSENT_LANES]);
    for (const lane of CONSENT_LANES) expect(card().querySelector(`[data-consent-lane="${lane}"]`)?.textContent).toContain(CONSENT_LANE_EFFECT[lane][0]);
    expect(card().querySelectorAll('[data-overlord-start-form] [data-consent-set-live]')).toHaveLength(1);
    expect(within(card().querySelector('[data-overlord-start-form] [data-consent-set-live]') as HTMLElement).getByRole('checkbox')).toHaveProperty('checked', true);
  });

  it('its body carries the lanes it listed, sorted, and the answer\'s refused consent record is said', async () => {
    const designate = vi.spyOn(api, 'overlordDesignate').mockResolvedValue({
      sessionId: 'lane-a-overlord', deadlineAt: AT, warnings: [], consent: { recorded: false, word: 'unmeasured', detail: 'db' },
    });
    await show(NEVER);
    fireEvent.click(start());
    await waitFor(() => expect(designate).toHaveBeenCalledTimes(1));
    expect(designate.mock.calls[0]![0]).toEqual({
      model: 'opus', accountPools: { pools: ['pool-a', 'pool-b'], untagged: false }, lanes: ['anchor-slot', 'continuity', 'launch-profile'],
    });
    expect(await screen.findByText(/consent was not recorded \(unmeasured: db\)/)).toBeTruthy();
  });

  it('a lane already live is not listed and not sent; an unticked box sends none', async () => {
    const designate = vi.spyOn(api, 'overlordDesignate').mockResolvedValue({ sessionId: 'lane-a-overlord', deadlineAt: AT, warnings: [] });
    laneArm.mockResolvedValue(arm(['launch-profile']) as never);
    await show(NEVER);
    expect(card().querySelector('[data-overlord-start-form] [data-consent-lane="launch-profile"]')).toBeNull();
    fireEvent.click(start());
    await waitFor(() => expect(designate).toHaveBeenCalledTimes(1));
    expect(designate.mock.calls[0]![0]).toMatchObject({ lanes: ['anchor-slot', 'continuity'] });
    cleanup();
    designate.mockClear();
    laneArm.mockResolvedValue(arm() as never);
    await show(NEVER);
    fireEvent.click(within(card().querySelector('[data-overlord-start-form] [data-consent-set-live]') as HTMLElement).getByRole('checkbox'));
    fireEvent.click(start());
    await waitFor(() => expect(designate).toHaveBeenCalledTimes(1));
    expect(designate.mock.calls[0]![0]).toMatchObject({ lanes: [] });
  });

  it('with every lane live the box is not drawn and the body carries `lanes: []`', async () => {
    const designate = vi.spyOn(api, 'overlordDesignate').mockResolvedValue({ sessionId: 'lane-a-overlord', deadlineAt: AT, warnings: [] });
    laneArm.mockResolvedValue(arm([...CONSENT_LANES]) as never);
    await show(NEVER);
    expect(card().querySelector('[data-overlord-start-form] [data-consent-set-live]')).toBeNull();
    fireEvent.click(start());
    await waitFor(() => expect(designate).toHaveBeenCalledTimes(1));
    expect(designate.mock.calls[0]![0]).toMatchObject({ lanes: [] });
  });

  it('an unread card lists all three lanes', async () => {
    laneArm.mockRejectedValue(new Error('offline'));
    await show(NEVER);
    expect(card().querySelectorAll('[data-overlord-start-form] [data-consent-lane]')).toHaveLength(3);
  });

  it('the Start control still says "Start now" once the consent is on, and keeps the plain label with none served', async () => {
    await show(ON);
    expect(start()).toBeTruthy();
    cleanup();
    await show(undefined);
    expect(within(card()).getByRole('button', { name: BODY_WORDS.start })).toBeTruthy();
  });
});
