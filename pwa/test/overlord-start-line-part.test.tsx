// The start line's draw (auto-start PR 4, Task 10): `StartLine` draws what `startLineOf` decides and nothing else. Its cases here are
// the draw alone (the place's own cases are in `overlord-place.test.tsx`): the headline, the gate's sentence and its link, the
// baseline wait, the lanes not live, and Try again on a stop only. Neutral names only: the repository is public.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import type { AutoStartGate } from '../../shared/overlord-autostart';
import { CONSENT_LANES, type ConsentAnswer } from '../../shared/overlord-consent';
import type { DesignationView } from '../../shared/overlord-designation';
import type { ReadinessStart, ReadinessWire } from '../../shared/overlord-readiness';
import { ApiError, api } from '../src/lib/api';
import type { LaneArmRead } from '../src/overlord/consentWords';
import { START_GATE_PLACE, GATE_PLACE_PATH } from '../src/overlord/startLine';
import { StartLine } from '../src/overlord/StartLinePart';
import { refreshOverlord, useOverlordStore } from '../src/stores/overlord';

vi.mock('../src/stores/overlord', async (orig) => ({ ...(await orig<typeof import('../src/stores/overlord')>()), refreshOverlord: vi.fn(async () => {}) }));

const AT = 1_700_000_000_000;
const POOLS = { pools: ['pool-a'], untagged: false };
const VALUES = { model: 'opus', accountPools: POOLS, lanes: [...CONSENT_LANES] } as const;
const consent = (tryAgainPending = false): ConsentAnswer =>
  ({ read: { word: 'on', values: VALUES, tryAgainPending }, proposal: null, startsWith: null });
const READY: ReadinessWire = { word: 'ready', since: AT, why: null, until: null, questionsGo: 'operator', restartable: true, strandCause: null };
const NO_ROW: DesignationView | null = null;
const startOf = (over: Partial<Extract<ReadinessStart, { gate: unknown }>>): ReadinessStart => ({ cause: 'live', gate: null, until: null, stop: null, ...over });
const row = (lane: string, live: boolean) => ({ lane, stored: live ? 'live' : 'shadow', detail: null, live, updatedAt: null, imported: null, marker: null });
const ARM_QUIZ = { baseline: { state: 'not-yet' }, pending: { ok: true, runs: [] }, unattended: { state: 'none' } };
const armRead = (live: readonly string[] = []): LaneArmRead => ({
  kind: 'read', view: { lanes: CONSENT_LANES.map((l) => row(l, live.includes(l))), quizBaseline: ARM_QUIZ } as never,
});
const UNREAD: LaneArmRead = { kind: 'unread' };

function draw(start: ReadinessStart | null, opts: { consent?: ConsentAnswer | undefined; laneArm?: LaneArmRead } = {}): ReturnType<typeof render> {
  act(() => useOverlordStore.setState({
    designation: { state: 'answered', at: AT, value: NO_ROW },
    readiness: { state: 'answered', at: AT, value: { ...READY, start } },
    consent: 'consent' in opts ? opts.consent : consent(),
  }));
  return render(<StartLine laneArm={opts.laneArm ?? armRead()} now={AT} signIn={{ kind: 'read', mode: 'passphrase' }} />);
}
const line = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-throne-start-line]');
const tryAgain = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-start-line-control="try-again"]');

let post: ReturnType<typeof vi.spyOn>;
beforeEach(() => { post = vi.spyOn(api, 'overlordAutoStart').mockResolvedValue({ ok: true }); vi.mocked(refreshOverlord).mockClear(); });
afterEach(() => { cleanup(); act(() => useOverlordStore.setState({ consent: undefined })); vi.restoreAllMocks(); });

describe('no line', () => {
  it('draws nothing while the consent is off, not served, or the lane is live', () => {
    for (const [c, s] of [[consent(), startOf({ cause: 'live' })], [undefined, startOf({ cause: 'failed', stop: 'third' })]] as const) {
      const { container } = draw(s, { consent: c });
      expect(container.querySelector('[data-throne-start-line]')).toBeNull();
      cleanup();
    }
  });
});

describe('Try again, on a stop only', () => {
  it('is drawn on a failed lane, posts {tryAgain:true} and reads the designation again', async () => {
    draw(startOf({ cause: 'failed', stop: 'recoveries' }));
    expect(line()?.textContent).toContain('Stopped before a seventh restart or rebind in 24 hours.');
    fireEvent.click(tryAgain()!);
    await waitFor(() => expect(refreshOverlord).toHaveBeenCalledTimes(1));
    expect(post.mock.calls).toEqual([[{ tryAgain: true }]]);
  });

  it.each(['backing-off', 'waiting', 'recovering', 'probe-due', 'pending'] as const)('is not drawn on %s', (cause) => {
    draw(startOf({ cause, gate: cause === 'waiting' ? 'auth-off' : null }));
    expect(line()).not.toBeNull();
    expect(tryAgain()).toBeNull();
  });

  it('is not drawn while the operator\'s Try again waits, and the line says so', () => {
    draw(startOf({ cause: 'failed', stop: 'third' }), { consent: consent(true) });
    expect(tryAgain()).toBeNull();
    expect(document.querySelector('[data-start-line-queued]')).not.toBeNull();
  });

  it('shows the door\'s refusal in words and keeps the button', async () => {
    post.mockRejectedValue(new ApiError(409, { ok: false, error: 'unmeasured' }));
    draw(startOf({ cause: 'failed', stop: 'third' }));
    fireEvent.click(tryAgain()!);
    await waitFor(() => expect(document.querySelector('[data-start-line-refusal]')?.textContent).toBe('Refused: unmeasured'));
    expect(tryAgain()).not.toBeNull();
  });
});

describe('Try again refused for sign-in, and the status role', () => {
  it('auth-off says sign-in is off and the start\'s Try again needs it, with the Security link', async () => {
    post.mockRejectedValue(new ApiError(501, { ok: false, error: 'auth-off' }));
    draw(startOf({ cause: 'failed', stop: 'third' }));
    fireEvent.click(tryAgain()!);
    const refusal = await waitFor(() => { const n = document.querySelector<HTMLElement>('[data-start-line-refusal]'); expect(n).not.toBeNull(); return n!; });
    expect(refusal.textContent).toContain('sign-in is off');
    expect(refusal.textContent).toContain('Try again');
    expect(refusal.textContent).not.toContain('cannot be recorded');
    expect(within(refusal).getByRole('link', { name: 'Settings › Security' }).getAttribute('href')).toBe('/settings/security');
  });

  it('only the headline is a status; the button and the alert are not inside one', () => {
    draw(startOf({ cause: 'failed', stop: 'third' }));
    expect(line()?.getAttribute('role')).toBeNull();
    const status = within(line()!).getAllByRole('status');
    expect(status).toHaveLength(1);
    expect(status[0]!.tagName).toBe('P');
    expect(status[0]!.textContent).toContain('Could not start');
    expect(status[0]!.contains(tryAgain())).toBe(false);
  });

  it('with sign-in read off and the consent unconfirmed, the line waits on sign-in', () => {
    act(() => useOverlordStore.setState({
      designation: { state: 'answered', at: AT, value: NO_ROW },
      readiness: { state: 'answered', at: AT, value: { ...READY, start: null } },
      consent: { read: { word: 'unconfirmed', why: 'never' }, proposal: null, startsWith: null },
    }));
    render(<StartLine laneArm={armRead()} now={AT} signIn={{ kind: 'read', mode: 'off' }} />);
    expect(line()?.getAttribute('data-throne-start-gate')).toBe('auth-off');
  });
});

describe('a wait names its gate, its place and what it adds', () => {
  it.each(Object.keys(START_GATE_PLACE) as AutoStartGate[])('%s: the sentence and the link to its one place', (gate) => {
    draw(startOf({ cause: 'waiting', gate }));
    const place = START_GATE_PLACE[gate];
    expect(line()?.textContent).toContain(`Waiting on ${place.name}`);
    expect(line()?.textContent).toContain(place.sentence);
    const link = within(line()!).queryByRole('link');
    if (place.link === null) expect(link).toBeNull();
    else {
      expect(link?.textContent).toBe(place.link);
      expect(link?.getAttribute('href')).toBe(GATE_PLACE_PATH[place.place]);
    }
  });

  it('the baseline gate says the wait, from the card\'s read', () => {
    draw(startOf({ cause: 'waiting', gate: 'baseline-missing' }));
    expect(document.querySelector('[data-start-line-baseline="slot"]')?.textContent).toContain('Waiting for the replay quiz\'s first baseline');
    cleanup();
    draw(startOf({ cause: 'waiting', gate: 'baseline-missing' }), { laneArm: UNREAD });
    expect(document.querySelector('[data-start-line-baseline="unread"]')).not.toBeNull();
  });

  it('the lanes gate names the ticked lanes that are not live, and none while the card is unread', () => {
    draw(startOf({ cause: 'waiting', gate: 'overlord-lanes-unarmed' }), { laneArm: armRead(['continuity']) });
    expect(document.querySelector('[data-start-line-lanes]')?.textContent).toBe('Not live yet: launch-profile, anchor-slot');
    cleanup();
    draw(startOf({ cause: 'waiting', gate: 'overlord-lanes-unarmed' }), { laneArm: UNREAD });
    expect(document.querySelector('[data-start-line-lanes]')).toBeNull();
  });
});
