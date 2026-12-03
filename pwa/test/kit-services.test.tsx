// The Kit place's Services part (Kit W5, Task 8; `kit/KitScreen.tsx`, ring L4; words in `kit/kitWords.ts`, ring L1): one row per remote
// service under the gateway line, from `GET /api/kit/services`. The console sends and the doors decide: Sign in goes through the card
// door and the section's one step-up, then the browser goes to the service; the paste field exists only for a sign-in started in
// paste mode and never keeps the address it was given. The api object is spied; neutral service names only (the repository is public).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import type { KitStoreAnswer, SignInService } from '../../shared/kit';
import { KIT_OAUTH_REFUSALS } from '../../shared/refusal';
import { ApiError, api } from '../src/lib/api';
import { KitScreen } from '../src/kit/KitScreen';
import { SIGN_IN_REFUSAL_WORDS, SERVICE_WORDS as S, type KitRead } from '../src/kit/kitWords';

const STORE: KitStoreAnswer = { ok: true, seeded: true, seededAt: 5, packages: [], sources: [], layers: [] };
const svc = (over: Partial<SignInService> = {}): SignInService => ({
  service: 'svc-a', host: 'host-a.example.org', adapter: 'svc-a', state: 'signed-out', signedInAt: null, expiresAt: null, tools: null, dropped: 0, homes: null, ...over,
});
const DAY = new Date(2026, 11, 2, 18, 0, 0).getTime();
const view = <T,>(v: T): KitRead<T> => ({ kind: 'view', view: v });
const services = (rows: SignInService[]): KitRead<{ v: 1; services: SignInService[] }> => view({ v: 1, services: rows });
const refused = (status: number, error: string): ApiError => new ApiError(status, { ok: false, error });
const client = () => ({
  stepUpStart: vi.fn().mockResolvedValue({ allowCredentialIdsB64url: [] }),
  stepUpFinish: vi.fn(),
  stepUpPassphrase: vi.fn().mockResolvedValue({ stepUpFreshUntil: Date.now() + 300_000 }),
});
const AUTH_URL = 'https://auth.example.org/authorize?client_id=client-a&state=state-a';

let servicesSpy: ReturnType<typeof vi.spyOn>;
let laneSpy: ReturnType<typeof vi.spyOn>;
let signInSpy: ReturnType<typeof vi.spyOn>;
let codeSpy: ReturnType<typeof vi.spyOn>;
let checkSpy: ReturnType<typeof vi.spyOn>;
let signOutSpy: ReturnType<typeof vi.spyOn>;
let replaceSpy: ReturnType<typeof vi.spyOn>;
let openSpy: ReturnType<typeof vi.spyOn>;
const assign = vi.fn();
const fake = { search: '', pathname: '/kit', hash: '' };
const originalLocation = window.location;

function installLocation(search: string): void {
  fake.search = search;
  Reflect.deleteProperty(window, 'location');
  Object.defineProperty(window, 'location', {
    value: { get search() { return fake.search; }, get pathname() { return fake.pathname; }, get hash() { return fake.hash; }, assign },
    configurable: true, writable: true,
  });
}

const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function open(rows: SignInService[] = [svc()], o: { live?: boolean | 'unreadable' } = {}): Promise<void> {
  servicesSpy.mockResolvedValue(services(rows));
  if (o.live === 'unreadable') laneSpy.mockRejectedValue(new Error('no answer'));
  else laneSpy.mockResolvedValue({ lanes: [{ lane: 'kit-gateway-oauth', stored: o.live === true ? 'live' : 'shadow', live: o.live === true, detail: null, updatedAt: 0, imported: null, marker: null }] });
  render(<KitScreen stepUpDeps={{ client: client() }} />);
  await settle();
}
const row = (name = 'svc-a'): HTMLElement => document.querySelector<HTMLElement>(`[data-kit-service="${name}"]`)!;
const press = async (name: string | RegExp, within_: HTMLElement = row()): Promise<void> => {
  fireEvent.click(within(within_).getByRole('button', { name }));
  await settle();
};

beforeEach(() => {
  vi.spyOn(api, 'kitStore').mockResolvedValue(view(STORE));
  vi.spyOn(api, 'kitDrift').mockResolvedValue(view({ ok: true, rows: [], census: { homesRead: 0, homesUnread: 0 }, rolesAt: null }));
  vi.spyOn(api, 'kitSeedPreview').mockResolvedValue(view({ ok: true, seeded: true }));
  servicesSpy = vi.spyOn(api, 'kitServices');
  laneSpy = vi.spyOn(api, 'laneArm');
  signInSpy = vi.spyOn(api, 'kitSignIn').mockResolvedValue({ ok: true, authorizeUrl: AUTH_URL });
  codeSpy = vi.spyOn(api, 'kitSignInCode').mockResolvedValue({ ok: true, state: 'signed-in', catalog: { ok: true, tools: 3, dropped: 0 } });
  checkSpy = vi.spyOn(api, 'kitServiceCheck').mockResolvedValue({ ok: true, tools: 7, dropped: 1 });
  signOutSpy = vi.spyOn(api, 'kitServiceSignOut').mockResolvedValue({ ok: true, signedOut: true, revoked: { refresh: 'revoked', access: 'revoked' } });
  assign.mockReset();
  installLocation('');
  replaceSpy = vi.spyOn(window.history, 'replaceState').mockImplementation((_s, _t, url) => { fake.search = new URL(String(url), 'http://x.example').search; });
  openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, 'location');
  Object.defineProperty(window, 'location', { value: originalLocation, configurable: true, writable: true });
});

describe('each state in words', () => {
  it.each<[string, Partial<SignInService>, string]>([
    ['signed in', { state: 'signed-in', signedInAt: DAY, tools: 18 }, 'Signed in on 2 Dec, 18 tools'],
    ['signed in, one tool', { state: 'signed-in', signedInAt: DAY, tools: 1 }, 'Signed in on 2 Dec, 1 tool'],
    ['signed in, tools not read', { state: 'signed-in', signedInAt: DAY, tools: null }, 'Signed in on 2 Dec, tools not measured'],
    ['expired', { state: 'expired', signedInAt: DAY }, 'Sign-in expired'],
    ['signed out', { state: 'signed-out' }, 'Not signed in'],
    ['unmeasured', { state: 'unmeasured', detail: 'the stored sign-in could not be read' }, 'Not measured: the stored sign-in could not be read'],
    ['unmeasured with no reason', { state: 'unmeasured' }, 'Not measured: no reason was given'],
  ])('%s', async (_n, over, words) => {
    await open([svc(over)]);
    expect(row().querySelector('[data-kit-service-state]')!.textContent).toBe(words);
    expect(row().getAttribute('data-kit-service-state-word')).toBe(over.state);
  });

  it('a service the gateway has dropped tools of says how many; a service with no adapter has no sign-in buttons', async () => {
    await open([svc({ state: 'signed-in', signedInAt: DAY, tools: 4, dropped: 2 }), svc({ service: 'svc-b', adapter: null, host: 'host-b.example.org' })]);
    expect(row().textContent).toContain('2 tools are left out');
    expect(within(row('svc-b')).queryByRole('button', { name: S.signIn })).toBeNull();
    expect(row('svc-b').textContent).toContain(S.noAdapter);
  });

  it('is drawn under the gateway line, inside the packages part, as one part named Services', async () => {
    await open();
    const part = document.querySelector('[data-kit-part="packages"]')!;
    expect(part.querySelector('[data-kit-services]')).not.toBeNull();
    expect(within(part as HTMLElement).getByRole('heading', { name: S.title })).toBeInTheDocument();
    expect(document.querySelectorAll('[data-kit-part]')).toHaveLength(3);
  });

  it("draws the OAuth services' gateway line beside Linear's, each from its own record (final review I1)", async () => {
    const at = DAY;
    const rec = (lane: 'live' | 'shadow', outcome: string, service = 'svc-a', tool = 'svc-a_tool-a') => ({ at, launch: { kind: 'fleet' as const, id: 'launch-a' }, service, tool, lane, outcome });
    vi.spyOn(api, 'kitStore').mockResolvedValue(view({
      ...STORE,
      gateway: { counts: { live: {}, shadow: { pass: 2 } }, last: [rec('shadow', 'pass', 'linear', 'linear_issue')], since: at },
      gatewayOAuth: {
        counts: { live: { pass: 1, 'tool-error': 1, 'catalog:service-refused': 1 }, shadow: {} },
        last: [rec('live', 'catalog:service-refused', 'svc-a', ''), rec('live', 'tool-error'), rec('live', 'pass')], since: at,
      },
    }));
    await open();
    const part = document.querySelector('[data-kit-part="packages"]')!;
    expect(part.querySelector('[data-kit-gateway]')!.textContent).toMatch(/^Gateway \(shadow\): 2 calls since .*, 2 would pass$/);
    expect(part.querySelector('[data-kit-gateway-oauth]')!.textContent)
      .toMatch(/^Gateway, Kit OAuth services \(live\): 2 calls since .*, 2 answered; 1 tool-list fetch failed$/);
  });

  describe('a failed live tool-list fetch (review 4749 F9b)', () => {
    const withFailed = (failed?: Record<string, { word: string; at: number }>): void => {
      vi.spyOn(api, 'kitStore').mockResolvedValue(view({
        ...STORE,
        gatewayOAuth: {
          counts: { live: { 'catalog:service-unreachable': 1 }, shadow: {} },
          last: [{ at: DAY, launch: { kind: 'fleet', id: 'launch-a' }, service: 'svc-a', tool: '', lane: 'live', outcome: 'catalog:service-unreachable' }],
          since: DAY, ...(failed === undefined ? {} : { catalogFailed: failed }),
        },
      }));
    };
    const failedLines = (): string[] => [...document.querySelectorAll('[data-kit-gateway-oauth-failed]')].map((e) => e.textContent ?? '');

    it('shows its word under the OAuth line for a signed-in service', async () => {
      withFailed({ 'svc-a': { word: 'service-unreachable', at: DAY } });
      await open([svc({ state: 'signed-in', signedInAt: DAY, tools: 2 })]);
      expect(failedLines()).toHaveLength(1);
      expect(failedLines()[0]).toMatch(/^svc-a: the last tool-list fetch failed \(service-unreachable\) at 18:00( · 2 Dec)?$/);
      expect(document.querySelector('[data-kit-gateway-oauth]')!.textContent).toMatch(/1 tool-list fetch failed$/);
    });

    it('shows nothing for a signed-out or expired service, though the server keeps the word', async () => {
      withFailed({ 'svc-a': { word: 'service-unreachable', at: DAY }, 'svc-b': { word: 'service-refused', at: DAY } });
      await open([svc({ state: 'signed-out' }), svc({ service: 'svc-b', state: 'expired', signedInAt: DAY })]);
      expect(failedLines()).toEqual([]);
    });

    it('an answer without the field draws the line exactly as before', async () => {
      withFailed();
      await open([svc({ state: 'signed-in', signedInAt: DAY, tools: 2 })]);
      expect(failedLines()).toEqual([]);
      expect(document.querySelector('[data-kit-gateway-oauth]')!.textContent).toMatch(/^Gateway, Kit OAuth services \(live\): 0 calls since .*, 0 answered; 1 tool-list fetch failed$/);
    });
  });

  it("a store answer with no OAuth record draws no OAuth line, and Linear's line as before", async () => {
    await open();
    expect(document.querySelector('[data-kit-gateway-oauth]')).toBeNull();
  });

  it('a lane answer with no list of lanes draws the page and keeps the fallback line (landing fix of #4090: the page threw)', async () => {
    servicesSpy.mockResolvedValue(services([svc({ homes: { n: 1, m: 2, unmeasured: 0 } })]));
    laneSpy.mockResolvedValue({} as never);
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent): void => { errors.push(e.error); };
    window.addEventListener('error', onError);
    try {
      render(<KitScreen stepUpDeps={{ client: client() }} />);
      await settle();
    } finally { window.removeEventListener('error', onError); }
    expect(errors).toEqual([]);
    expect(document.querySelectorAll('[data-kit-service]')).toHaveLength(1);
    expect(document.querySelector('[data-kit-service-homes]')).not.toBeNull();
  });

  it('a read with no view says so in words and draws no row', async () => {
    servicesSpy.mockResolvedValue({ kind: 'refused', word: 'auth-off' });
    laneSpy.mockResolvedValue({ lanes: [] });
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    expect(document.querySelectorAll('[data-kit-service]')).toHaveLength(0);
    const note = document.querySelector('[data-kit-unread="services"]')!;
    expect(note.textContent).toContain('service sign-ins');
    expect(note.textContent).not.toContain('auth-off');
  });
});

describe('Sign in', () => {
  it('asks the step-up first, and once confirmed sends the sign-in and navigates to the address the server answered', async () => {
    await open();
    signInSpy.mockRejectedValueOnce(refused(403, 'step-up-required'));
    await press(S.signIn);
    expect(signInSpy).toHaveBeenCalledTimes(1);
    expect(signInSpy).toHaveBeenLastCalledWith('svc-a', 'callback');
    expect(assign).not.toHaveBeenCalled();
    fireEvent.change(within(row()).getByLabelText('Passphrase'), { target: { value: 'pass' } });
    fireEvent.click(within(row()).getByRole('button', { name: 'Confirm with passphrase' }));
    await settle();
    await press(S.signIn);
    expect(signInSpy).toHaveBeenCalledTimes(2);
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith(AUTH_URL);
  });

  it('navigates only to a web address: an answer with none, or a script address, goes nowhere', async () => {
    await open();
    signInSpy.mockResolvedValueOnce({ ok: true });
    await press(S.signIn);
    signInSpy.mockResolvedValueOnce({ ok: true, authorizeUrl: 'javascript:alert(1)' });
    await press(S.signIn);
    signInSpy.mockResolvedValueOnce('unreadable');
    await press(S.signIn);
    expect(assign).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
    expect(row().textContent).toContain(S.signInNoAddress);
  });

  it('every refusal word of the sign-in has its own sentence, shown instead of the word, and no two read alike', async () => {
    await open();
    const seen = new Set<string>();
    for (const word of Object.keys(KIT_OAUTH_REFUSALS)) {
      signInSpy.mockRejectedValueOnce(refused(409, word));
      await press(S.signIn);
      const text = row().querySelector('[data-settings-refusal]')!.textContent!;
      expect(text, word).toBe(SIGN_IN_REFUSAL_WORDS[word as keyof typeof SIGN_IN_REFUSAL_WORDS]);
      expect(text, word).not.toContain(word);
      seen.add(text);
    }
    expect(seen.size).toBe(Object.keys(KIT_OAUTH_REFUSALS).length);
    expect(assign).not.toHaveBeenCalled();
  });

  it('a callback sign-in with no public address says to use the pasted address', async () => {
    await open();
    signInSpy.mockRejectedValueOnce(refused(409, 'origin-unset'));
    await press(S.signIn);
    expect(row().textContent).toContain('Use a pasted address');
  });

  it('a gate refusal (sign-in off) reads as its own sentence', async () => {
    await open();
    signInSpy.mockRejectedValueOnce(refused(403, 'auth-off'));
    await press(S.signIn);
    expect(row().querySelector('[data-settings-refusal]')!.textContent).toContain('Sign-in is off');
  });
});

describe('the paste field', () => {
  const PASTED = 'http://127.0.0.1:53682/callback?code=PASTE-SENTINEL-code&state=state-a';

  it('is absent until a sign-in is started in paste mode, and a callback sign-in never shows it', async () => {
    await open();
    expect(within(row()).queryByLabelText(S.pasteLabel)).toBeNull();
    await press(S.signIn);
    expect(within(row()).queryByLabelText(S.pasteLabel)).toBeNull();
    await press(S.signInPasted);
    expect(signInSpy).toHaveBeenLastCalledWith('svc-a', 'paste');
    expect(within(row()).getByLabelText(S.pasteLabel)).toBeInTheDocument();
    // A button the operator taps opens the service's page: never a pop-up opened after the step-up's await (a browser may block it),
    // and no navigation away from the console.
    expect(openSpy).not.toHaveBeenCalled();
    expect(assign).toHaveBeenCalledTimes(1);
    fireEvent.click(within(row()).getByRole('button', { name: S.openSignIn }));
    expect(openSpy).toHaveBeenCalledWith(AUTH_URL, '_blank', 'noopener,noreferrer');
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it('posts the pasted address once, then keeps it nowhere: not in the field, the page, a log line or a second post', async () => {
    const logs = [vi.spyOn(console, 'log'), vi.spyOn(console, 'info'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error'), vi.spyOn(console, 'debug')];
    await open([svc({ state: 'signed-out' })]);
    servicesSpy.mockResolvedValue(services([svc({ state: 'signed-in', signedInAt: DAY, tools: 3 })]));
    await press(S.signInPasted);
    const field = within(row()).getByLabelText(S.pasteLabel) as HTMLInputElement;
    fireEvent.change(field, { target: { value: PASTED } });
    expect(field.value).toBe(PASTED);
    await press(S.finishPaste);
    expect(codeSpy).toHaveBeenCalledTimes(1);
    expect(codeSpy).toHaveBeenCalledWith('svc-a', PASTED);
    expect(field.value, 'the field was cleared at the post').toBe('');
    expect(within(row()).queryByLabelText(S.pasteLabel), 'the field is gone').toBeNull();
    expect(document.body.innerHTML).not.toContain('PASTE-SENTINEL');
    for (const l of logs) expect(JSON.stringify(l.mock.calls)).not.toContain('PASTE-SENTINEL');
    expect(row().textContent).toContain(S.signedInNow);
    expect(row().querySelector('[data-kit-service-state]')!.textContent).toContain('Signed in on 2 Dec, 3 tools');
  });

  it('a refused paste keeps nothing either, and says why in its own sentence, not the raw word and not the address', async () => {
    await open();
    await press(S.signInPasted);
    fireEvent.change(within(row()).getByLabelText(S.pasteLabel), { target: { value: PASTED } });
    codeSpy.mockRejectedValueOnce(refused(400, 'oauth-state-expired'));
    await press(S.finishPaste);
    expect(row().textContent).toContain(SIGN_IN_REFUSAL_WORDS['oauth-state-expired']);
    expect(document.body.innerHTML).not.toContain('PASTE-SENTINEL');
    expect(row().textContent).not.toContain('oauth-state-expired');
    expect(within(row()).queryByLabelText(S.pasteLabel)).toBeNull();
  });

  it('an empty field sends nothing', async () => {
    await open();
    await press(S.signInPasted);
    await press(S.finishPaste);
    expect(codeSpy).not.toHaveBeenCalled();
    expect(row().textContent).toContain(S.pasteEmpty);
  });

  it('a sign-in whose tool list could not be fetched still says signed in, and why the list is missing', async () => {
    await open();
    codeSpy.mockResolvedValueOnce({ ok: true, state: 'signed-in', catalog: { ok: false, word: 'service-unreachable' } });
    await press(S.signInPasted);
    fireEvent.change(within(row()).getByLabelText(S.pasteLabel), { target: { value: PASTED } });
    await press(S.finishPaste);
    expect(row().textContent).toContain(S.toolListUnread(SIGN_IN_REFUSAL_WORDS['service-unreachable']));
  });
});

describe('Check again and Sign out', () => {
  it('are offered for a service that has a sign-in, and not for one that has none', async () => {
    await open([svc({ state: 'signed-in', signedInAt: DAY, tools: 2 }), svc({ service: 'svc-b', adapter: 'svc-b', state: 'signed-out' })]);
    expect(within(row()).getByRole('button', { name: S.checkAgain })).toBeInTheDocument();
    expect(within(row()).getByRole('button', { name: S.signOut })).toBeInTheDocument();
    expect(within(row('svc-b')).queryByRole('button', { name: S.checkAgain })).toBeNull();
    expect(within(row('svc-b')).queryByRole('button', { name: S.signOut })).toBeNull();
  });

  it('Check again sends the check without a step-up, says what it found, and reads the services again', async () => {
    await open([svc({ state: 'signed-in', signedInAt: DAY, tools: 2 })]);
    const before = servicesSpy.mock.calls.length;
    await press(S.checkAgain);
    expect(checkSpy).toHaveBeenCalledWith('svc-a');
    expect(row().textContent).toContain(S.checked(7, 1));
    expect(servicesSpy.mock.calls.length).toBe(before + 1);
  });

  it('Sign out sends the sign-out, says it, and reads the services again; a revoke that was not confirmed is said too', async () => {
    await open([svc({ state: 'signed-in', signedInAt: DAY, tools: 2 })]);
    const before = servicesSpy.mock.calls.length;
    await press(S.signOut);
    expect(signOutSpy).toHaveBeenCalledWith('svc-a');
    expect(row().textContent).toContain(S.signedOutNow);
    expect(row().textContent).not.toContain(S.revokeNotConfirmed);
    expect(servicesSpy.mock.calls.length).toBe(before + 1);
    signOutSpy.mockResolvedValueOnce({ ok: true, signedOut: true, revoked: { refresh: 'failed', access: 'revoked' } });
    await press(S.signOut);
    expect(row().textContent).toContain(S.revokeNotConfirmed);
  });

  it.each([['service-sign-in-expired', 'Sign in again'], ['service-signed-out', 'Sign in first']])('Check again answered %s tells the operator to sign in, not the generic line', async (word, tail) => {
    await open([svc({ state: 'expired', signedInAt: DAY })]);
    checkSpy.mockRejectedValueOnce(refused(409, word));
    await press(S.checkAgain);
    const text = row().querySelector('[data-settings-refusal]')!.textContent!;
    expect(text).toContain(tail);
    expect(text).toBe(SIGN_IN_REFUSAL_WORDS[word as keyof typeof SIGN_IN_REFUSAL_WORDS]);
  });

  it.each<[string, (name: string) => Promise<void>]>([
    ['a callback Sign in', async () => { await press(S.signIn); }],
    ['Check again', async () => { await press(S.checkAgain); }],
    ['Sign out', async () => { await press(S.signOut); }],
    ['another paste sign-in that is refused', async () => { signInSpy.mockRejectedValueOnce(refused(409, 'oauth-busy')); await press(S.signInPasted); }],
  ])('the paste panel closes on a new start: %s', async (_n, start) => {
    await open([svc({ state: 'signed-in', signedInAt: DAY, tools: 2 })]);
    await press(S.signInPasted);
    expect(within(row()).getByLabelText(S.pasteLabel)).toBeInTheDocument();
    await start('x');
    expect(within(row()).queryByLabelText(S.pasteLabel)).toBeNull();
    expect(within(row()).queryByRole('button', { name: S.openSignIn })).toBeNull();
  });

  it('a refused check reads in words', async () => {
    await open([svc({ state: 'signed-in', signedInAt: DAY, tools: 2 })]);
    checkSpy.mockRejectedValueOnce(refused(409, 'oauth-busy'));
    await press(S.checkAgain);
    expect(row().querySelector('[data-settings-refusal]')!.textContent).toBe(SIGN_IN_REFUSAL_WORDS['oauth-busy']);
  });
});

describe('the fallback line: how many homes hold their own sign-in', () => {
  const line = (name = 'svc-a'): string | null => row(name).querySelector('[data-kit-service-homes]')?.textContent ?? null;

  it.each<[string, SignInService['homes'], string | null]>([
    ['all read', { n: 2, m: 3, unmeasured: 0 }, 'Signed in on 2 of 3 homes'],
    ['some not read', { n: 2, m: 4, unmeasured: 1 }, 'Signed in on 2 of 4 homes, 1 not measured'],
    ['none read', { n: 0, m: 3, unmeasured: 3 }, 'Not measured on any home'],
    ['no census', null, null],
  ])('a service with no adapter shows it: %s', async (_n, homes, words) => {
    await open([svc({ adapter: null, homes })]);
    expect(line()).toBe(words);
  });

  it('a service whose lane is not live shows it; once the lane is live it is left out', async () => {
    await open([svc({ homes: { n: 1, m: 2, unmeasured: 0 } })], { live: false });
    expect(line()).toBe('Signed in on 1 of 2 homes');
    cleanup();
    await open([svc({ homes: { n: 1, m: 2, unmeasured: 0 } })], { live: true });
    expect(line()).toBeNull();
  });

  it('a lane answer with no row for the OAuth lane is not live either: the line is shown', async () => {
    servicesSpy.mockResolvedValue(services([svc({ homes: { n: 1, m: 2, unmeasured: 0 } })]));
    laneSpy.mockResolvedValue({ lanes: [] });
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    expect(line()).toBe('Signed in on 1 of 2 homes');
  });

  it('a lane read that fails is not live: the line is shown, never hidden on a guess', async () => {
    await open([svc({ homes: { n: 1, m: 2, unmeasured: 0 } })], { live: 'unreadable' });
    expect(line()).toBe('Signed in on 1 of 2 homes');
  });

  it('a service with no adapter shows it even when the lane is live', async () => {
    await open([svc({ adapter: null, homes: { n: 1, m: 1, unmeasured: 0 } })], { live: true });
    expect(line()).toBe('Signed in on 1 of 1 home');
  });
});

describe('the return notice (?signin=<word>)', () => {
  const notice = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-kit-signin-notice]');
  const openWith = async (search: string): Promise<void> => { installLocation(search); await open(); };

  it('signed-in shows the notice and takes the word out of the address, once', async () => {
    await openWith('?signin=signed-in');
    expect(notice()!.textContent).toBe('Signed in.');
    expect(notice()!.getAttribute('data-kit-signin-notice')).toBe('ok');
    expect(replaceSpy).toHaveBeenCalledTimes(1);
    expect(String(replaceSpy.mock.calls[0]![2])).toBe('/kit');
    cleanup();
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    expect(notice(), 'a reload does not show it again').toBeNull();
  });

  it('oauth-denied shows its own sentence, never the word', async () => {
    await openWith('?signin=oauth-denied');
    expect(notice()!.textContent).toBe(SIGN_IN_REFUSAL_WORDS['oauth-denied']);
    expect(notice()!.getAttribute('data-kit-signin-notice')).toBe('warn');
    expect(notice()!.textContent).not.toContain('oauth-denied');
  });

  it('an unknown word shows the generic line and its value is drawn nowhere', async () => {
    await openWith('?signin=%3Cb%3Eevil-word-here%3C%2Fb%3E');
    expect(notice()!.textContent).toBe(S.notice.unknown);
    expect(document.body.innerHTML).not.toContain('evil-word-here');
    expect(String(replaceSpy.mock.calls[0]![2])).toBe('/kit');
  });

  it('an inherited object key is no word either', async () => {
    await openWith('?signin=constructor');
    expect(notice()!.textContent).toBe(S.notice.unknown);
  });

  it('other parameters and the fragment stay in the address', async () => {
    fake.hash = '#top';
    await openWith('?a=1&signin=signed-in&b=2');
    expect(String(replaceSpy.mock.calls[0]![2])).toBe('/kit?a=1&b=2#top');
    fake.hash = '';
  });

  it.each<[string, KitRead<never>]>([
    ['absent', { kind: 'absent' }],
    ['refused', { kind: 'refused', word: 'store-unreadable' }],
    ['unreadable', { kind: 'unreadable' }],
  ])('the notice is shown, and the address cleaned once, when the store read is %s', async (_n, storeRead) => {
    vi.spyOn(api, 'kitStore').mockResolvedValue(storeRead);
    installLocation('?signin=oauth-denied');
    servicesSpy.mockResolvedValue(services([svc()]));
    laneSpy.mockResolvedValue({ lanes: [] });
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    expect(notice()!.textContent).toBe(SIGN_IN_REFUSAL_WORDS['oauth-denied']);
    expect(replaceSpy).toHaveBeenCalledTimes(1);
  });

  it('no parameter, no notice and no history write', async () => {
    await openWith('');
    expect(notice()).toBeNull();
    expect(replaceSpy).not.toHaveBeenCalled();
  });
});
