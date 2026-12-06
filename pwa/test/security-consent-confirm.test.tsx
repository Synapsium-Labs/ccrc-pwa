// Settings › Security › Your sign-in: the start consent's confirm beside the first passkey (auto-start PR 4, Task 12; open choice 3).
// It is drawn under the passkey list only while `consentPasskeyShown` holds (sign-in armed, a passkey, the consent unconfirmed, the
// Overlord advertised), and its wrapper mounts the page's ONE step-up, only while it is drawn. Neutral names only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AuthStatus, PasskeyListResponse } from '../../shared/api';
import type { ConsentAnswer } from '../../shared/overlord-consent';
import { ApiError, api } from '../src/lib/api';
import type { PasskeysRead } from '../src/screens/settings/SettingsDataProvider';
import { YourSignInCard } from '../src/screens/settings/YourSignInCard';
import { useOverlordStore } from '../src/stores/overlord';

// One-instance rule: every mounted `useStepUp` is counted.
const stepUpMounts = vi.hoisted(() => ({ live: 0, peak: 0, total: 0 }));
vi.mock('../src/accounts/useStepUp', async (orig) => {
  const real = await orig<typeof import('../src/accounts/useStepUp')>();
  const { useEffect } = await import('react');
  return {
    ...real,
    useStepUp: (...args: Parameters<typeof real.useStepUp>) => {
      useEffect(() => {
        stepUpMounts.live += 1;
        stepUpMounts.total += 1;
        stepUpMounts.peak = Math.max(stepUpMounts.peak, stepUpMounts.live);
        return () => { stepUpMounts.live -= 1; };
      }, []);
      return real.useStepUp(...args);
    },
  };
});

const AT = 1_700_000_000_000;
const POOLS = { pools: ['pool-a'], untagged: false };
const consentOf = (read: ConsentAnswer['read']): ConsentAnswer =>
  ({ read, proposal: { model: 'opus', accountPools: POOLS }, startsWith: { model: 'opus', accountPools: POOLS, from: 'proposal' } });
const NEVER = consentOf({ word: 'unconfirmed', why: 'never' });
const ON = consentOf({ word: 'on', values: { model: 'opus', accountPools: POOLS, lanes: [] }, tryAgainPending: false });
const UNMEASURED = consentOf({ word: 'unmeasured', detail: 'db' });

const status = (over: Partial<AuthStatus> = {}): Partial<AuthStatus> => ({ authed: true, passkeysEnrolled: 1, mode: 'passphrase', ...over });
const listOf = (n: number): PasskeysRead => ({
  kind: 'read',
  list: { storeUnreadable: false, credentials: Array.from({ length: n }, (_, i) => ({ credentialIdB64url: `cred-${i}`, label: `Laptop ${i}`, enrolledAt: AT, lastUsedAt: AT })) } as PasskeyListResponse,
});
const stepClient = () => ({
  stepUpStart: vi.fn().mockResolvedValue({ allowCredentialIdsB64url: [] }),
  stepUpFinish: vi.fn(),
  stepUpPassphrase: vi.fn().mockResolvedValue({ stepUpFreshUntil: Date.now() + 300_000 }),
});

let post: ReturnType<typeof vi.spyOn>;
function draw(consent: ConsentAnswer | undefined, opts: { status?: Partial<AuthStatus>; passkeys?: PasskeysRead; caps?: readonly string[] } = {}): void {
  act(() => useOverlordStore.setState({ caps: { state: 'answered', value: opts.caps ?? ['overlord-v1'], at: AT }, consent }));
  render(<YourSignInCard status={opts.status ?? status()} passkeys={opts.passkeys ?? listOf(1)} refreshAuth={() => {}} stepUpDeps={{ client: stepClient() }} />);
}
const confirm = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-consent-confirm]');

beforeEach(() => {
  stepUpMounts.live = 0; stepUpMounts.peak = 0; stepUpMounts.total = 0;
  post = vi.spyOn(api, 'overlordAutoStart').mockResolvedValue({ ok: true });
  vi.spyOn(api, 'laneArm').mockRejectedValue(new Error('offline'));
});
afterEach(() => { cleanup(); act(() => useOverlordStore.setState({ consent: undefined })); vi.restoreAllMocks(); });

describe('drawn beside the first passkey', () => {
  it('with sign-in armed, a passkey and the consent unconfirmed: under the passkey list, with ONE step-up instance', () => {
    draw(NEVER);
    expect(confirm()).not.toBeNull();
    const list = document.querySelector('.settings-passkeys')!;
    expect(list.compareDocumentPosition(confirm()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(stepUpMounts.peak).toBe(1);
  });

  it('a passkey known only from the status count is enough', () => {
    draw(NEVER, { passkeys: { kind: 'failed' }, status: status({ passkeysEnrolled: 2 }) });
    expect(confirm()).not.toBeNull();
  });

  it('its title is an h4 under the Your sign-in card\'s h3', () => {
    draw(NEVER);
    expect(screen.getByRole('heading', { name: 'Start the Overlord by itself', level: 4 })).toBeTruthy();
  });

  it('Confirm posts the consent on through that handle, and a step-up-required refusal draws one Confirm it\'s you', async () => {
    post.mockRejectedValueOnce(new ApiError(403, { ok: false, error: 'step-up-required' }));
    draw(NEVER);
    // Confirm waits for the Shadow lanes card's read (loading, then read or failed) before it is offered.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm' })).toHaveProperty('disabled', false));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(document.querySelectorAll('[data-step-up]')).toHaveLength(1));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]![0]).toMatchObject({ state: 'on', model: 'opus', accountPools: POOLS });
    expect(stepUpMounts.peak).toBe(1);
  });
});

describe('not drawn', () => {
  it('with no passkey (status count 0, list empty): the no-passkey case', () => {
    draw(NEVER, { passkeys: listOf(0), status: status({ passkeysEnrolled: 0 }) });
    expect(confirm()).toBeNull();
    expect(stepUpMounts.total, 'no step-up is mounted while the confirm is not drawn').toBe(0);
  });

  it('with the consent on', () => {
    draw(ON);
    expect(confirm()).toBeNull();
    expect(stepUpMounts.total).toBe(0);
  });

  it('with the consent unmeasured, or not served', () => {
    draw(UNMEASURED);
    expect(confirm()).toBeNull();
    cleanup();
    draw(undefined);
    expect(confirm()).toBeNull();
  });

  it('with no overlord-v1 capability word', () => {
    draw(NEVER, { caps: [] });
    expect(confirm()).toBeNull();
  });

  it('with sign-in off', () => {
    draw(NEVER, { status: status({ mode: 'off' }) });
    expect(confirm()).toBeNull();
  });
});
