// The console's Kit place (Kit W1 B1; `kit/KitScreen.tsx`, ring L4): four parts drawn from three reads (`GET /api/kit`, `/drift`, `/seed`),
// each read once on open and again only on Read again, never polled. The console sends and the doors decide: a layer or a source
// is written through the card door, and a refusal reads as a sentence from `kitWords.ts`, never as its wire word. The api object is
// spied; neutral names only (the repository is public).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { FLEET_ROLE_NAMES } from '../../shared/fleetRoles';
import type { DriftRow, KitDriftAnswer, KitPackage, KitSeedAnswer, KitStoreAnswer, SeedPlan } from '../../shared/kit';
import { ApiError, api } from '../src/lib/api';
import { KitScreen } from '../src/kit/KitScreen';
import { doorWordText, type KitRead } from '../src/kit/kitWords';

const pkg = (name: string, over: Partial<KitPackage> = {}): KitPackage => ({
  name, version: '1.2.0', source: 'market-a', kind: 'claude-code-plugin',
  parts: { skills: ['skill-a'], agents: [], mcpServers: [], hookEvents: [] }, ...over,
});
const LONG = 'a-very-long-package-name-that-must-wrap-on-a-phone-and-never-scroll-the-page@market-a';
const storeOf = (over: Partial<KitStoreAnswer> = {}): KitStoreAnswer => ({
  ok: true, seeded: true, seededAt: 5,
  packages: [pkg('pkg-a@market-a'), pkg('pkg-b@market-a', { parts: { skills: [], agents: [], mcpServers: [], hookEvents: ['PreToolUse'] } }), pkg('pkg-c@market-a', { parts: 'unmeasured' }), pkg(LONG), pkg('ccrc', { source: 'builtin' })],
  sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }, { name: 'market-b', kind: 'git', location: 'org-b/market-b', trusted: false }],
  layers: [{ scope: 'role', key: 'worker', packages: ['pkg-a@market-a', 'pkg-b@market-a'] }, { scope: 'project', key: 'project-a', packages: ['pkg-a@market-a'] }],
  ...over,
});
const row = (over: Partial<DriftRow> = {}): DriftRow => ({
  sessionId: 's1', account: 'acct-a', project: 'project-a', role: 'worker', state: 'same', why: null, kit: [], loadsNow: [], missing: [], extra: [],
  homeOnly: { skills: [], agents: [], mcpServers: [], foreignHooks: 0 }, userSourceLoads: false, ...over,
});
const driftOf = (rows: DriftRow[] = [], over: Partial<KitDriftAnswer> = {}): KitDriftAnswer => ({ ok: true, rows, census: { homesRead: 2, homesUnread: 0 }, rolesAt: 1, ...over });
const plan = (over: Partial<SeedPlan> = {}): SeedPlan => ({
  homesRead: 3, homesUnread: ['acct-c'], packages: [], sources: [], roleLayers: [], majority: ['pkg-a@market-a'],
  leftOut: [{ name: 'pkg-z@market-z', reason: 'untrusted-source' }], ...over,
});
const EXPECT = { homesRead: 3, homesUnread: 1, digest: 'ab'.repeat(32) };
const preview = (held: string[] = [], p: SeedPlan = plan()): KitSeedAnswer => ({ ok: true, seeded: false, plan: p, expect: EXPECT, roleLayersHeld: held });
const SEEDED: KitSeedAnswer = { ok: true, seeded: true };

const client = () => ({
  stepUpStart: vi.fn().mockResolvedValue({ allowCredentialIdsB64url: [] }),
  stepUpFinish: vi.fn(),
  stepUpPassphrase: vi.fn().mockResolvedValue({ stepUpFreshUntil: Date.now() + 300_000 }),
});
const refused = (status: number, error: string): ApiError => new ApiError(status, { ok: false, error });
/** What a read answers (`KitRead`): its view, or a refusal word, an absent read, an unreadable answer. */
const view = <T,>(v: T): KitRead<T> => ({ kind: 'view', view: v });
const refusedRead = (word: string | null): KitRead<never> => ({ kind: 'refused', word });

let kitSpy: ReturnType<typeof vi.spyOn>;
let driftSpy: ReturnType<typeof vi.spyOn>;
let seedSpy: ReturnType<typeof vi.spyOn>;
let layerSpy: ReturnType<typeof vi.spyOn>;
let trustSpy: ReturnType<typeof vi.spyOn>;
let applySpy: ReturnType<typeof vi.spyOn>;

const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function open(o: { store?: KitStoreAnswer; drift?: KitDriftAnswer; seed?: KitSeedAnswer } = {}): Promise<void> {
  kitSpy.mockResolvedValue(view(o.store ?? storeOf()));
  driftSpy.mockResolvedValue(view(o.drift ?? driftOf()));
  seedSpy.mockResolvedValue(view(o.seed ?? SEEDED));
  render(<KitScreen stepUpDeps={{ client: client() }} />);
  await settle();
}
const part = (name: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-kit-part="${name}"]`);
const layerRow = (id: string): HTMLElement => document.querySelector<HTMLElement>(`[data-kit-layer="${id}"]`)!;

beforeEach(() => {
  kitSpy = vi.spyOn(api, 'kitStore');
  driftSpy = vi.spyOn(api, 'kitDrift');
  seedSpy = vi.spyOn(api, 'kitSeedPreview');
  layerSpy = vi.spyOn(api, 'setKitLayer').mockResolvedValue({ ok: true, widened: false });
  trustSpy = vi.spyOn(api, 'setKitSourceTrust').mockResolvedValue({ ok: true });
  applySpy = vi.spyOn(api, 'applyKitSeed').mockResolvedValue({ ok: true, seeded: true });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the four parts, in order, from the three reads', () => {
  it('draws Drift, Layers, Packages and sources and Seed, in that order, while unseeded', async () => {
    await open({ store: storeOf({ seeded: false }), seed: preview() });
    const names = Array.from(document.querySelectorAll('[data-kit-part]')).map((e) => e.getAttribute('data-kit-part'));
    expect(names).toEqual(['drift', 'layers', 'packages', 'seed']);
    expect(screen.getByRole('heading', { level: 1, name: 'Kit' })).toBeInTheDocument();
  });

  it('reads each door once on open and never polls', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await open();
      await act(async () => { await vi.advanceTimersByTimeAsync(10 * 60_000); });
      expect(kitSpy).toHaveBeenCalledTimes(1);
      expect(driftSpy).toHaveBeenCalledTimes(1);
      expect(seedSpy).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it('Read again reads all three once more', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Read again' }));
    await settle();
    expect(kitSpy).toHaveBeenCalledTimes(2);
    expect(driftSpy).toHaveBeenCalledTimes(2);
    expect(seedSpy).toHaveBeenCalledTimes(2);
  });

  it('a server without the kit draws one sentence and no part', async () => {
    kitSpy.mockResolvedValue({ kind: 'absent' });
    driftSpy.mockResolvedValue({ kind: 'absent' });
    seedSpy.mockResolvedValue({ kind: 'absent' });
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    expect(document.querySelectorAll('[data-kit-part]')).toHaveLength(0);
    expect(document.querySelector('[data-kit-absent]')).not.toBeNull();
  });
});

describe('Drift', () => {
  it('says N of M sessions differ, K unmeasured, and one row per session with its account, project, role, state and names', async () => {
    const rows = [
      row({ sessionId: 'a', state: 'differs', missing: ['pkg-a@market-a'], extra: ['pkg-x@market-x'] }),
      row({ sessionId: 'b', state: 'same', account: 'acct-b', project: 'project-b' }),
      row({ sessionId: 'c', state: 'unmeasured', why: 'home-unread', account: 'acct-c' }),
    ];
    await open({ drift: driftOf(rows) });
    const drift = part('drift')!;
    expect(drift.querySelector('[data-kit-drift-summary]')!.textContent).toBe('1 of 3 sessions differ, 1 unmeasured');
    const a = drift.querySelector<HTMLElement>('[data-kit-drift-row="a"]')!;
    expect(a.textContent).toContain('acct-a');
    expect(a.textContent).toContain('project-a');
    expect(a.textContent).toContain('worker');
    expect(a.getAttribute('data-kit-state')).toBe('differs');
    expect(a.textContent).toContain('Differs');
    expect(a.textContent).toContain('pkg-a@market-a');
    expect(a.textContent).toContain('pkg-x@market-x');
    expect(drift.querySelectorAll('[data-kit-drift-row]')).toHaveLength(3);
  });

  it('an unmeasured row says why in words, and a null account shows its reason, never a guessed account or the wire word', async () => {
    const rows = [
      row({ sessionId: 'c', state: 'unmeasured', why: 'account-unmeasured', account: null }),
      row({ sessionId: 'd', state: 'unmeasured', why: 'kit-refused:untrusted-source' }),
    ];
    await open({ drift: driftOf(rows) });
    const c = document.querySelector<HTMLElement>('[data-kit-drift-row="c"]')!;
    const why = c.querySelector('[data-kit-why]')!.textContent!;
    expect(why.length).toBeGreaterThan(10);
    expect(why).not.toContain('account-unmeasured');
    expect(c.querySelector('[data-kit-account]')!.textContent).toBe('Account unknown');
    expect(document.querySelector('[data-kit-drift-row="d"] [data-kit-why]')!.textContent).not.toContain('kit-refused');
    expect(document.body.textContent).not.toContain('untrusted-source');
  });

  it('a refused drift read says which read failed and why, in words: the sentence for census-unreadable, no raw word, no HTTP', async () => {
    kitSpy.mockResolvedValue(view(storeOf()));
    driftSpy.mockResolvedValue(refusedRead('census-unreadable'));
    seedSpy.mockResolvedValue(view(SEEDED));
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    const note = part('drift')!.querySelector('[data-kit-unread="drift"]')!.textContent!;
    expect(note).toContain('drift');
    expect(note).toContain(doorWordText('census-unreadable'));
    expect(document.body.textContent).not.toContain('census-unreadable');
    expect(document.body.textContent).not.toContain('HTTP');
    expect(part('layers')).not.toBeNull();
  });

  it('a refused seed preview says its own part and the sentence for ccd-too-old, while the store is unseeded', async () => {
    kitSpy.mockResolvedValue(view(storeOf({ seeded: false })));
    driftSpy.mockResolvedValue(view(driftOf()));
    seedSpy.mockResolvedValue(refusedRead('ccd-too-old'));
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    const note = part('seed')!.querySelector('[data-kit-unread="seed"]')!.textContent!;
    expect(note).toContain('seed preview');
    expect(note).toContain(doorWordText('ccd-too-old'));
    expect(document.body.textContent).not.toContain('ccd-too-old');
    expect(document.body.textContent).not.toContain('HTTP');
  });

  it('an unknown refusal word reads as the generic sentence, and an unreadable answer and a request with no answer each say so', async () => {
    kitSpy.mockResolvedValue({ kind: 'no-answer' });
    driftSpy.mockResolvedValue(refusedRead('a-word-from-a-newer-server'));
    seedSpy.mockResolvedValue({ kind: 'unreadable' });
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    expect(part('drift')!.querySelector('[data-kit-unread="drift"]')!.textContent).toContain(doorWordText(null));
    expect(document.body.textContent).not.toContain('a-word-from-a-newer-server');
    expect(document.querySelector('[data-kit-unread="store"]')!.textContent).toContain('no answer');
  });

  it('an unreadable seed answer is drawn, never dropped', async () => {
    kitSpy.mockResolvedValue(view(storeOf({ seeded: false })));
    driftSpy.mockResolvedValue(view(driftOf()));
    seedSpy.mockResolvedValue({ kind: 'unreadable' });
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    expect(part('seed')!.querySelector('[data-kit-unread="seed"]')!.textContent).toContain('could not read');
  });

  it('a drift read an older server answers 404 says this server has no kit read for the drift, never nothing', async () => {
    kitSpy.mockResolvedValue(view(storeOf()));
    driftSpy.mockResolvedValue({ kind: 'absent' });
    seedSpy.mockResolvedValue(view(SEEDED));
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    expect(part('drift')!.querySelector('[data-kit-unread="drift"]')!.textContent).toContain('no kit read for the drift');
  });
});

describe('Layers', () => {
  it('one row per role in the fleet-role order, then the stored project layers', async () => {
    await open();
    const ids = Array.from(part('layers')!.querySelectorAll('[data-kit-layer]')).map((e) => e.getAttribute('data-kit-layer'));
    expect(ids).toEqual([...FLEET_ROLE_NAMES.map((r) => `role:${r}`), 'project:project-a']);
  });

  it('Remove sends the layer without that name through the layer door', async () => {
    await open();
    fireEvent.click(within(layerRow('role:worker')).getByRole('button', { name: /^Remove pkg-b@market-a/ }));
    await settle();
    expect(layerSpy).toHaveBeenCalledWith('role', 'worker', ['pkg-a@market-a']);
    expect(kitSpy.mock.calls.length, 'the screen reads again after a save').toBeGreaterThan(1);
  });

  it('the add picker offers store packages not in the layer, never ccrc, and Add sends the layer with the pick', async () => {
    await open();
    const row = layerRow('role:worker');
    const select = within(row).getByRole('combobox') as HTMLSelectElement;
    const options = Array.from(select.options).map((o) => o.value).filter((v) => v !== '');
    expect(options).toEqual([LONG, 'pkg-c@market-a', 'ccrc-linear', 'ccrc-atlassian'].sort());
    expect(options).not.toContain('ccrc');
    expect(options).not.toContain('pkg-a@market-a');
    expect(Array.from(select.options).find((o) => o.value === 'ccrc-linear')!.textContent, 'the service package is marked').toBe('ccrc-linear (gateway service)');
    fireEvent.change(select, { target: { value: 'pkg-c@market-a' } });
    fireEvent.click(within(row).getByRole('button', { name: /^Add/ }));
    await settle();
    expect(layerSpy).toHaveBeenCalledWith('role', 'worker', ['pkg-a@market-a', 'pkg-b@market-a', 'pkg-c@market-a']);
  });

  it('a refusal reads as a sentence, never its wire word', async () => {
    await open();
    layerSpy.mockRejectedValue(refused(400, 'unknown-package'));
    fireEvent.click(within(layerRow('role:worker')).getByRole('button', { name: /^Remove pkg-b@market-a/ }));
    await settle();
    const text = document.querySelector('[data-settings-refusal="layer:role:worker"]')!.textContent!;
    expect(text.length).toBeGreaterThan(10);
    expect(text).not.toContain('unknown-package');
  });

  it('a widening the gate asks to confirm shows the confirm beside the layer, and the layer is not changed until it is pressed again', async () => {
    await open();
    layerSpy.mockRejectedValueOnce(refused(403, 'step-up-required'));
    const row = layerRow('role:worker');
    fireEvent.change(within(row).getByRole('combobox'), { target: { value: 'pkg-c@market-a' } });
    fireEvent.click(within(row).getByRole('button', { name: /^Add/ }));
    await settle();
    expect(layerSpy).toHaveBeenCalledTimes(1);
    expect(within(row).getByLabelText('Passphrase')).toBeInTheDocument();
  });
});

describe('Packages and sources', () => {
  it('each package shows its version, source and parts, and a hook, or parts that may conceal one, gets a warning line', async () => {
    await open();
    const a = document.querySelector<HTMLElement>('[data-kit-package="pkg-a@market-a"]')!;
    expect(a.textContent).toContain('1.2.0');
    expect(a.textContent).toContain('market-a');
    expect(a.textContent).toContain('skill-a');
    expect(a.querySelector('[data-kit-hook-warning]')).toBeNull();
    const b = document.querySelector<HTMLElement>('[data-kit-package="pkg-b@market-a"]')!;
    expect(b.querySelector('[data-kit-hook-warning]')!.textContent).toContain('PreToolUse');
    const c = document.querySelector<HTMLElement>('[data-kit-package="pkg-c@market-a"]')!;
    expect(c.querySelector('[data-kit-hook-warning]')).not.toBeNull();
  });

  it('a source shows its trust, and the toggle sends the opposite through the source door', async () => {
    await open();
    const b = document.querySelector<HTMLElement>('[data-kit-source="market-b"]')!;
    expect(b.textContent).toContain('Not trusted');
    fireEvent.click(within(b).getByRole('button', { name: 'Trust market-b' }));
    await settle();
    expect(trustSpy).toHaveBeenCalledWith('market-b', true);
    const a = document.querySelector<HTMLElement>('[data-kit-source="market-a"]')!;
    expect(a.textContent).toContain('Trusted');
    fireEvent.click(within(a).getByRole('button', { name: 'Stop trusting market-a' }));
    await settle();
    expect(trustSpy).toHaveBeenCalledWith('market-a', false);
  });
});

/** A read that stays in flight until the test lets it land. */
function deferred<T>(): { promise: Promise<T>; land: (v: T) => void } {
  let land!: (v: T) => void;
  const promise = new Promise<T>((r) => { land = r; });
  return { promise, land };
}

// F3: a row and Apply stay held until the re-read after a write has landed, so a second act is never sent from the old list.
describe('a second act before the re-read lands is not offered', () => {
  it('a layer row holds Remove, Add and the picker until the store is read again, then offers them', async () => {
    await open();
    const rereadStore = deferred<KitRead<KitStoreAnswer>>();
    kitSpy.mockImplementation(() => rereadStore.promise);
    const row = layerRow('role:worker');
    fireEvent.click(within(row).getByRole('button', { name: /^Remove pkg-b@market-a/ }));
    await settle();
    expect(layerSpy).toHaveBeenCalledTimes(1);
    for (const b of within(row).getAllByRole('button')) expect(b, b.getAttribute('aria-label') ?? '').toBeDisabled();
    expect(within(row).getByRole('combobox')).toBeDisabled();
    fireEvent.click(within(row).getByRole('button', { name: /^Remove pkg-a@market-a/ }));
    await settle();
    expect(layerSpy, 'the second act was not sent').toHaveBeenCalledTimes(1);
    await act(async () => { rereadStore.land(view(storeOf({ layers: [{ scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] }] }))); });
    await settle();
    expect(within(layerRow('role:worker')).getByRole('button', { name: /^Remove pkg-a@market-a/ })).toBeEnabled();
  });

  it('Apply and a source toggle are held the same way', async () => {
    await open({ store: storeOf({ seeded: false }), seed: preview() });
    const rereadSeed = deferred<KitRead<KitSeedAnswer>>();
    const rereadStore = deferred<KitRead<KitStoreAnswer>>();
    seedSpy.mockImplementation(() => rereadSeed.promise);
    kitSpy.mockImplementation(() => rereadStore.promise);
    const apply = within(part('seed')!).getByRole('button', { name: 'Apply the seed' });
    fireEvent.click(apply);
    await settle();
    expect(applySpy).toHaveBeenCalledTimes(1);
    expect(apply).toBeDisabled();
    fireEvent.click(apply);
    await settle();
    expect(applySpy, 'a second Apply was not sent').toHaveBeenCalledTimes(1);
    await act(async () => { rereadSeed.land(view(SEEDED)); rereadStore.land(view(storeOf())); });
    await settle();
    expect(part('seed')).toBeNull();
  });

  // A refusal and a step-up are answers too: the row is freed once the re-read after them lands.
  it.each([
    ['a refused write', refused(400, 'unknown-package'), false],
    ['a write answered with the step-up', refused(403, 'step-up-required'), true],
  ])('%s frees the row once the re-read lands', async (_name, failure, step) => {
    await open();
    layerSpy.mockRejectedValueOnce(failure);
    const rereadStore = deferred<KitRead<KitStoreAnswer>>();
    kitSpy.mockImplementation(() => rereadStore.promise);
    const row = layerRow('role:worker');
    fireEvent.click(within(row).getByRole('button', { name: /^Remove pkg-b@market-a/ }));
    await settle();
    expect(layerSpy).toHaveBeenCalledTimes(1);
    expect(within(row).getByRole('combobox'), 'held until the re-read lands').toBeDisabled();
    await act(async () => { rereadStore.land(view(storeOf())); });
    await settle();
    const after = layerRow('role:worker');
    if (step) {
      // The step-up itself holds the row while its confirm stands; once it is answered the row must not stay held by the write.
      expect(within(after).getByLabelText('Passphrase'), 'the confirm stands').toBeInTheDocument();
      fireEvent.change(within(after).getByLabelText('Passphrase'), { target: { value: 'pass' } });
      fireEvent.click(within(after).getByRole('button', { name: 'Confirm with passphrase' }));
      await settle();
    }
    expect(within(layerRow('role:worker')).getByRole('combobox'), 'the picker is offered again').toBeEnabled();
    expect(within(layerRow('role:worker')).getByRole('button', { name: /^Remove pkg-a@market-a/ }), 'Remove is offered again').toBeEnabled();
  });

  // N2: a row is freed by an APPLIED store read, never by its own read's call returning when a newer read dropped its answer.
  it('a write on one row, then a write on another before the first re-read lands: no row is offered again until the newest read is drawn', async () => {
    await open();
    const writeA = deferred<{ ok: true; widened: false }>();
    layerSpy.mockImplementationOnce(() => writeA.promise).mockResolvedValueOnce({ ok: true, widened: false });
    const read1 = deferred<KitRead<KitStoreAnswer>>();
    const read2 = deferred<KitRead<KitStoreAnswer>>();
    kitSpy.mockImplementationOnce(() => read1.promise).mockImplementationOnce(() => read2.promise);
    // Write A (the worker row) is sent and left pending; write B (the project row) lands first and starts the first store read.
    fireEvent.click(within(layerRow('role:worker')).getByRole('button', { name: /^Remove pkg-b@market-a/ }));
    await settle();
    fireEvent.click(within(layerRow('project:project-a')).getByRole('button', { name: /^Remove pkg-a@market-a/ }));
    await settle();
    expect(layerSpy).toHaveBeenCalledTimes(2);
    expect(kitSpy).toHaveBeenCalledTimes(2); // the open read, then B's
    await act(async () => { writeA.land({ ok: true, widened: false }); });
    await settle();
    expect(kitSpy).toHaveBeenCalledTimes(3); // A's, the newest
    // The first re-read answers, and its answer is dropped for the newer one: the project row must stay held.
    await act(async () => { read1.land(view(storeOf())); });
    await settle();
    const projectRemove = within(layerRow('project:project-a')).queryByRole('button', { name: /^Remove pkg-a@market-a/ });
    expect(projectRemove === null || (projectRemove as HTMLButtonElement).disabled, 'the project row is held while the newest read is in flight').toBe(true);
    for (const b of within(layerRow('role:worker')).getAllByRole('button')) expect(b, 'the worker row is held too').toBeDisabled();
    await act(async () => { read2.land(view(storeOf({ layers: [{ scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] }, { scope: 'project', key: 'project-a', packages: [] }] }))); });
    await settle();
    expect(within(layerRow('role:worker')).getByRole('button', { name: /^Remove pkg-a@market-a/ })).toBeEnabled();
  });

  // F2: the reading hold covers the Trust toggle and Apply too, not only the layer rows.
  it('a store read still in flight after another row\'s write lands keeps the Trust toggle disabled until the newest read is drawn', async () => {
    await open();
    const read = deferred<KitRead<KitStoreAnswer>>();
    kitSpy.mockImplementationOnce(() => read.promise);
    fireEvent.click(within(layerRow('role:worker')).getByRole('button', { name: /^Remove pkg-b@market-a/ }));
    await settle();
    expect(layerSpy).toHaveBeenCalledTimes(1);
    expect(kitSpy).toHaveBeenCalledTimes(2);
    const toggle = () => within(document.querySelector<HTMLElement>('[data-kit-source="market-b"]')!).getByRole('button', { name: /^(Trust|Stop trusting) market-b/ });
    expect(toggle(), 'the Trust toggle is held while the read is in flight').toBeDisabled();
    await act(async () => { read.land(view(storeOf())); });
    await settle();
    expect(toggle(), 'offered again once the read is drawn').toBeEnabled();
  });

  it('a store read still in flight after a layer write lands keeps Apply disabled until the newest read is drawn', async () => {
    await open({ store: storeOf({ seeded: false }), seed: preview() });
    const read = deferred<KitRead<KitStoreAnswer>>();
    kitSpy.mockImplementationOnce(() => read.promise);
    fireEvent.click(within(layerRow('project:project-a')).getByRole('button', { name: /^Remove pkg-a@market-a/ }));
    await settle();
    expect(layerSpy).toHaveBeenCalledTimes(1);
    expect(kitSpy).toHaveBeenCalledTimes(2);
    expect(within(part('seed')!).getByRole('button', { name: /Apply/ }), 'Apply is held while the read is in flight').toBeDisabled();
    await act(async () => { read.land(view(storeOf({ seeded: false }))); });
    await settle();
    expect(within(part('seed')!).getByRole('button', { name: /Apply/ })).toBeEnabled();
  });

  // A1: the hold is RELEASED, not only taken.
  it('Apply is offered again after a refused apply once the re-reads land', async () => {
    await open({ store: storeOf({ seeded: false }), seed: preview() });
    applySpy.mockRejectedValueOnce(refused(409, 'census-changed'));
    fireEvent.click(within(part('seed')!).getByRole('button', { name: 'Apply the seed' }));
    await settle();
    expect(applySpy).toHaveBeenCalledTimes(1);
    expect(within(part('seed')!).getByRole('button', { name: /Apply/ })).toBeEnabled();
  });

  it('a source toggle is offered again once the re-read lands', async () => {
    await open();
    const rereadStore = deferred<KitRead<KitStoreAnswer>>();
    kitSpy.mockImplementation(() => rereadStore.promise);
    const toggle = within(document.querySelector<HTMLElement>('[data-kit-source="market-b"]')!).getByRole('button', { name: 'Trust market-b' });
    fireEvent.click(toggle);
    await settle();
    expect(toggle).toBeDisabled();
    await act(async () => { rereadStore.land(view(storeOf())); });
    await settle();
    expect(within(document.querySelector<HTMLElement>('[data-kit-source="market-b"]')!).getByRole('button', { name: /^(Trust|Stop trusting) market-b/ })).toBeEnabled();
  });

  // A2: a row settles on the store read; the drift census runs unawaited.
  it('a saved row is offered again when the store read lands, though the drift read is still in flight', async () => {
    await open();
    const rereadStore = deferred<KitRead<KitStoreAnswer>>();
    const rereadDrift = deferred<KitRead<KitDriftAnswer>>();
    kitSpy.mockImplementation(() => rereadStore.promise);
    driftSpy.mockImplementation(() => rereadDrift.promise);
    fireEvent.click(within(layerRow('role:worker')).getByRole('button', { name: /^Remove pkg-b@market-a/ }));
    await settle();
    await act(async () => { rereadStore.land(view(storeOf())); });
    await settle();
    expect(within(layerRow('role:worker')).getByRole('combobox')).toBeEnabled();
    await act(async () => { rereadDrift.land(view(driftOf())); });
  });

  // A3: Apply's label follows the hold.
  it('Apply reads Applying while it is held, not a disabled "Apply the seed"', async () => {
    await open({ store: storeOf({ seeded: false }), seed: preview() });
    const rereadStore = deferred<KitRead<KitStoreAnswer>>();
    const rereadSeed = deferred<KitRead<KitSeedAnswer>>();
    kitSpy.mockImplementation(() => rereadStore.promise);
    seedSpy.mockImplementation(() => rereadSeed.promise);
    fireEvent.click(within(part('seed')!).getByRole('button', { name: 'Apply the seed' }));
    await settle();
    const apply = within(part('seed')!).getByRole('button', { name: /Appl/ });
    expect(apply).toBeDisabled();
    expect(apply.textContent).toBe('Applying…');
    await act(async () => { rereadStore.land(view(storeOf())); rereadSeed.land(view(SEEDED)); });
  });

  it('a source toggle is held until the store is read again', async () => {
    await open();
    const rereadStore = deferred<KitRead<KitStoreAnswer>>();
    kitSpy.mockImplementation(() => rereadStore.promise);
    const b = document.querySelector<HTMLElement>('[data-kit-source="market-b"]')!;
    const toggle = within(b).getByRole('button', { name: 'Trust market-b' });
    fireEvent.click(toggle);
    await settle();
    expect(toggle).toBeDisabled();
    fireEvent.click(toggle);
    await settle();
    expect(trustSpy).toHaveBeenCalledTimes(1);
    await act(async () => { rereadStore.land(view(storeOf())); });
  });
});

// F4: an untrusted package is marked in the layer lists, the picker and the packages, with one sentence pointing at the source's Trust control.
describe('a package whose source is not trusted', () => {
  const store = (): KitStoreAnswer => storeOf({
    packages: [pkg('pkg-a@market-a'), pkg('pkg-b@market-b', { source: 'market-b' }), pkg('pkg-q', { source: '' }), pkg('ccrc', { source: 'builtin' })],
    layers: [{ scope: 'role', key: 'worker', packages: ['pkg-b@market-b'] }, { scope: 'project', key: 'project-a', packages: [] }],
  });

  it('is marked in the layer that holds it, naming the source and its Trust control', async () => {
    await open({ store: store() });
    const note = layerRow('role:worker').querySelector('[data-kit-untrusted="pkg-b@market-b"]')!;
    expect(note.textContent).toContain('pkg-b@market-b');
    expect(note.textContent).toContain('market-b');
    expect(note.textContent).toContain('Trust');
    expect(layerRow('role:reviewer').querySelector('[data-kit-untrusted]')).toBeNull();
    const item = document.querySelector<HTMLElement>('[data-kit-package="pkg-b@market-b"]')!;
    expect(item.querySelector('[data-kit-untrusted]')).not.toBeNull();
    expect(document.querySelector('[data-kit-package="pkg-a@market-a"] [data-kit-untrusted]')).toBeNull();
  });

  it('is offered in the picker with the mark, and a package with no marketplace is not offered at all', async () => {
    await open({ store: store() });
    const select = within(layerRow('project:project-a')).getByRole('combobox') as HTMLSelectElement;
    const byValue = Object.fromEntries(Array.from(select.options).filter((o) => o.value !== '').map((o) => [o.value, o.textContent]));
    expect(Object.keys(byValue).sort()).toEqual(['ccrc-atlassian', 'ccrc-linear', 'pkg-a@market-a', 'pkg-b@market-b']);
    expect(byValue['pkg-a@market-a']).toBe('pkg-a@market-a');
    expect(byValue['pkg-b@market-b']).toContain('not trusted');
  });

  it('a package with no marketplace already in a layer says its source cannot be trusted here', async () => {
    await open({ store: storeOf({ ...store(), layers: [{ scope: 'project', key: 'project-a', packages: ['pkg-q'] }] }) });
    const note = layerRow('project:project-a').querySelector('[data-kit-untrusted="pkg-q"]')!;
    expect(note.textContent).toContain('no marketplace');
  });
});

// M3, M4, M5, M7, M9
describe('the console\'s smaller readings', () => {
  it('M3: a role row whose layer is held says the held sentence, not "apply the seed first"', async () => {
    await open({ store: storeOf({ seeded: false }), seed: preview(['worker']) });
    expect(layerRow('role:worker').querySelector('[data-kit-roles-from-seed]')!.textContent).toContain('already stored');
    const other = layerRow('role:reviewer').querySelector('[data-kit-roles-from-seed]')!.textContent!;
    expect(other, 'A4: Apply is disabled for the whole store, so every role row says so, naming the held role').toContain('stored for worker');
    expect(other).not.toContain('Apply the seed first');
    expect(other).not.toContain('A layer for this role');
  });

  it('A4: while the seed read is refused, the stored role layers hold, and every role row says the held sentence', async () => {
    kitSpy.mockResolvedValue(view(storeOf({ seeded: false })));
    driftSpy.mockResolvedValue(view(driftOf()));
    seedSpy.mockResolvedValue(refusedRead('ccd-too-old'));
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    expect(layerRow('role:worker').querySelector('[data-kit-roles-from-seed]')!.textContent).toContain('A layer for this role is already stored');
    expect(layerRow('role:reviewer').querySelector('[data-kit-roles-from-seed]')!.textContent).toContain('stored for worker');
  });

  it('M4: a failed store read is said in the Packages part too, not drawn as empty', async () => {
    kitSpy.mockResolvedValue(refusedRead('store-unreadable'));
    driftSpy.mockResolvedValue(view(driftOf()));
    seedSpy.mockResolvedValue(view(SEEDED));
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    expect(part('packages')!.querySelector('[data-kit-unread="store"]')!.textContent).toContain(doorWordText('store-unreadable'));
  });

  it('M5: an unmeasured role in a drift row reads in words, never the wire word', async () => {
    await open({ drift: driftOf([row({ sessionId: 'r', state: 'unmeasured', why: 'role-unmeasured', role: 'unmeasured' })]) });
    const head = document.querySelector<HTMLElement>('[data-kit-drift-row="r"] .kit-item-head')!;
    expect(head.textContent).toContain('project-a · role not measured');
    expect(head.textContent).not.toMatch(/ · unmeasured/);
  });

  it('M7: a drift row draws its home-only names, and a same row that carries some does not read Same', async () => {
    const own = { skills: ['skill-h'], agents: [], mcpServers: [], foreignHooks: 1 };
    await open({ drift: driftOf([row({ sessionId: 'h', homeOnly: own }), row({ sessionId: 'p' })]) });
    const h = document.querySelector<HTMLElement>('[data-kit-drift-row="h"]')!;
    expect(h.querySelector('[data-kit-state-label]')!.textContent).not.toBe('Same');
    expect(h.querySelector('[data-kit-home-only]')!.textContent).toContain('skill-h');
    expect(h.textContent).toMatch(/1 hook/);
    const p = document.querySelector<HTMLElement>('[data-kit-drift-row="p"]')!;
    expect(p.querySelector('[data-kit-state-label]')!.textContent).toBe('Same');
    expect(p.querySelector('[data-kit-home-only]')).toBeNull();
  });

  it('M9: Read again is held while a read is in flight, so a second press stacks no census', async () => {
    await open();
    const pending = deferred<KitRead<KitDriftAnswer>>();
    driftSpy.mockImplementation(() => pending.promise);
    const again = screen.getByRole('button', { name: 'Read again' });
    fireEvent.click(again);
    await settle();
    expect(again).toBeDisabled();
    fireEvent.click(again);
    await settle();
    expect(driftSpy, 'one read on open and one on the first press').toHaveBeenCalledTimes(2);
    await act(async () => { pending.land(view(driftOf())); });
    await settle();
    expect(screen.getByRole('button', { name: 'Read again' })).toBeEnabled();
  });
});

describe('role layers before the seed', () => {
  it('unseeded: a role layer has no add or remove control and says role layers come from the seed; a project layer stays editable', async () => {
    await open({ store: storeOf({ seeded: false }), seed: preview() });
    const worker = layerRow('role:worker');
    expect(within(worker).queryByRole('button')).toBeNull();
    expect(worker.querySelector('[data-kit-roles-from-seed]')!.textContent).toContain('Apply the seed first');
    expect(within(layerRow('project:project-a')).getAllByRole('button').length).toBeGreaterThan(0);
  });
  it('seeded: the role layer has its controls and no such sentence', async () => {
    await open();
    const worker = layerRow('role:worker');
    expect(within(worker).getAllByRole('button').length).toBeGreaterThan(0);
    expect(worker.querySelector('[data-kit-roles-from-seed]')).toBeNull();
  });
});

describe('a source with no name or no location', () => {
  it('has no Trust toggle without a name, and shows its kind alone without a location', async () => {
    await open({ store: storeOf({ sources: [{ name: '', kind: 'other', location: '', trusted: false }, { name: 'market-b', kind: 'git', location: '', trusted: false }] }) });
    const none = document.querySelector<HTMLElement>('[data-kit-source=""]')!;
    expect(within(none).queryByRole('button')).toBeNull();
    const b = document.querySelector<HTMLElement>('[data-kit-source="market-b"]')!;
    expect(b.textContent).not.toContain('Git ·');
    expect(b.textContent).toContain('Git');
    expect(b.textContent, 'the kind is a label, never the wire word').not.toMatch(/\bgit\b/);
    expect(within(b).getByRole('button', { name: 'Trust market-b' })).toBeTruthy();
  });
});

describe('Seed', () => {
  it('while unseeded shows the counts, the majority set and the packages left out with their reason in words', async () => {
    await open({ store: storeOf({ seeded: false }), seed: preview() });
    const seed = part('seed')!;
    expect(seed.textContent).toContain('3 homes read');
    expect(seed.textContent).toContain('1 home not read');
    expect(seed.textContent).toContain('pkg-a@market-a');
    const left = seed.querySelector('[data-kit-left-out]')!;
    expect(left.textContent).toContain('pkg-z@market-z');
    expect(left.textContent).not.toContain('untrusted-source');
  });

  it('an empty majority with packages left out does not say nothing reached a majority', async () => {
    await open({ store: storeOf({ seeded: false }), seed: preview([], plan({ majority: [] })) });
    const seed = part('seed')!;
    expect(seed.textContent).not.toContain('No package is enabled in more than half');
    expect(seed.textContent).toContain('is left out');
    cleanup();
    await open({ store: storeOf({ seeded: false }), seed: preview([], plan({ majority: [], leftOut: [] })) });
    expect(part('seed')!.textContent).toContain('No package is enabled in more than half');
  });

  it('a package with no marketplace is left out with that said, not "not trusted yet"', async () => {
    await open({ store: storeOf({ seeded: false }), seed: preview([], plan({ leftOut: [{ name: 'pkg-q', reason: 'untrusted-source' }], packages: [pkg('pkg-q', { source: '' })] })) });
    const left = part('seed')!.querySelector('[data-kit-left-out]')!;
    expect(left.textContent).toContain('names no marketplace');
    expect(left.textContent).not.toContain('not trusted yet');
  });

  it('is not drawn once seeded, and the store says it is seeded in words', async () => {
    await open({ seed: SEEDED });
    expect(part('seed')).toBeNull();
    expect(document.querySelector('[data-kit-seeded]')!.textContent).toBe('The store is seeded.');
  });

  // M9: a failed seed read is said even when the store read failed too; it never vanishes with the part.
  it('says a failed seed read when the store read failed as well', async () => {
    kitSpy.mockResolvedValue({ kind: 'no-answer' });
    driftSpy.mockResolvedValue(view(driftOf()));
    seedSpy.mockResolvedValue(refusedRead('ccd-too-old'));
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    expect(part('seed')!.querySelector('[data-kit-unread="seed"]')!.textContent).toContain(doorWordText('ccd-too-old'));
  });

  it('Apply sends the preview\'s expectation unchanged, then reads again', async () => {
    await open({ store: storeOf({ seeded: false }), seed: preview() });
    fireEvent.click(within(part('seed')!).getByRole('button', { name: 'Apply the seed' }));
    await settle();
    expect(applySpy).toHaveBeenCalledWith(EXPECT);
    expect(seedSpy.mock.calls.length).toBeGreaterThan(1);
  });

  it('names the roles whose stored layers stand and disables Apply', async () => {
    await open({ store: storeOf({ seeded: false }), seed: preview(['worker', 'reviewer']) });
    const seed = part('seed')!;
    expect(seed.querySelector('[data-kit-roles-held]')!.textContent).toContain('worker, reviewer');
    expect(within(seed).getByRole('button', { name: 'Apply the seed' })).toBeDisabled();
  });

  it('a refused apply reads as a sentence, never its wire word', async () => {
    await open({ store: storeOf({ seeded: false }), seed: preview() });
    applySpy.mockRejectedValue(refused(409, 'census-changed'));
    fireEvent.click(within(part('seed')!).getByRole('button', { name: 'Apply the seed' }));
    await settle();
    const text = document.querySelector('[data-settings-refusal="seed"]')!.textContent!;
    expect(text).not.toContain('census-changed');
    expect(text.length).toBeGreaterThan(10);
  });
});

describe('the credential gateway line (Kit W4)', () => {
  const grow = (outcome: string, lane: 'live' | 'shadow' = 'shadow') => ({ at: 1, launch: { kind: 'fleet' as const, id: 'launch-a' }, service: 'service-a', tool: 'tool-a', lane, outcome });
  const line = (): string | null => document.querySelector('[data-kit-gateway]')?.textContent ?? null;

  it('draws the shadow line with its last refusals', async () => {
    await open({ store: storeOf({ gateway: { counts: { live: {}, shadow: { pass: 2, 'no-grant': 2 } }, last: [grow('no-grant'), grow('pass'), grow('no-grant'), grow('pass')], since: 1_700_000_000_000 } }) });
    expect(line()).toMatch(/^Gateway \(shadow\): 4 calls since .+, 2 would pass; last refusals: no-grant ×2$/);
  });

  it('draws the empty ring as one plain sentence', async () => {
    await open({ store: storeOf({ gateway: { counts: { live: {}, shadow: {} }, last: [], since: 1_700_000_000_000 } }) });
    expect(line()).toBe('Gateway: no call recorded yet (a restart empties the record)');
  });

  it('draws nothing when the server sends no record', async () => {
    await open();
    expect(line()).toBeNull();
  });
});
