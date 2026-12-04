// The character's names in the console's store (delegated rulings PR 1; plan `2026-12-03-dr-naming.md` Task 5): folded from
// every face answer, kept on the device for the first paint, saved only through the server. `fetch` is stubbed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import {
  CHARACTER_NAMES_STORAGE_KEY, endNameCard, initCharacter, markPoolNameUsed, resetCharacterForTests, saveCharacterName, useCharacterNames,
  useSavedName,
} from '../src/lib/character';

type Reply = { status: number; body: unknown };
const calls: Array<{ method: string; body: unknown }> = [];
function stubFetch(answer: (method: string, body: unknown) => Reply): void {
  vi.stubGlobal('fetch', vi.fn(async (_input: unknown, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, body });
    const r = answer(method, body);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  }));
}
const row = (over: Record<string, unknown> = {}): Reply =>
  ({ status: 200, body: { character: 'dark-lord', updatedAt: 1, names: {}, nameCardEnded: false, ...over } });

beforeEach(() => { resetCharacterForTests(); localStorage.clear(); calls.length = 0; });
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe('the names in the store', () => {
  it('an older server (no names on the answer) hides the field and keeps the card shut', async () => {
    stubFetch(() => ({ status: 200, body: { character: 'dark-lord', updatedAt: 1 } }));
    const { result } = renderHook(() => useCharacterNames());
    act(() => { initCharacter(); });
    await waitFor(() => expect(calls).toHaveLength(1));
    await waitFor(() => expect(result.current).toEqual({ supported: false, names: {}, cardEnded: true, pool: {} }));
  });

  it('a server that keeps names: supported, its names and its card, and the copy written from the answer', async () => {
    stubFetch(() => row({ names: { 'dark-lord': "Zz'Alpha" } }));
    const { result } = renderHook(() => ({ names: useCharacterNames(), saved: useSavedName() }));
    act(() => { initCharacter(); });
    await waitFor(() => expect(result.current.names.supported).toBe(true));
    expect(result.current.names).toEqual({ supported: true, names: { 'dark-lord': "Zz'Alpha" }, cardEnded: false, pool: {} });
    expect(result.current.saved).toBe("Zz'Alpha");
    expect(JSON.parse(localStorage.getItem(CHARACTER_NAMES_STORAGE_KEY)!)).toEqual({ 'dark-lord': "Zz'Alpha" });
  });

  it('the copy paints first, not supported, and the answer replaces it', async () => {
    localStorage.setItem(CHARACTER_NAMES_STORAGE_KEY, JSON.stringify({ 'dark-lord': 'Skarvex', cat: 'Tom', orb: 'Lu"mirel' }));
    let release: (() => void) | null = null;
    vi.stubGlobal('fetch', vi.fn(async () => {
      await new Promise<void>((res) => { release = res; });
      return new Response(JSON.stringify(row({ names: { 'dark-lord': 'Gloamrick' } }).body), { status: 200 });
    }));
    const { result } = renderHook(() => useCharacterNames());
    act(() => { initCharacter(); });
    // Only the names the parser accepts, under known characters, are read from the copy.
    expect(result.current).toEqual({ supported: false, names: { 'dark-lord': 'Skarvex' }, cardEnded: true, pool: {} });
    await waitFor(() => expect(release).not.toBeNull());
    act(() => { release!(); });
    await waitFor(() => expect(result.current.names).toEqual({ 'dark-lord': 'Gloamrick' }));
  });

  it('a save posts the name, and the card end with it when asked, and folds the answer', async () => {
    stubFetch((method, body) => method === 'GET' ? row()
      : row({ names: { orb: (body as { name: { value: string } }).name.value }, nameCardEnded: true }));
    const { result } = renderHook(() => useCharacterNames());
    act(() => { initCharacter(); });
    await waitFor(() => expect(result.current.supported).toBe(true));
    let outcome: string | null = null;
    await act(async () => { outcome = await saveCharacterName('orb', 'Lumirel the Unclouded', true); });
    expect(outcome).toBe('saved');
    expect(calls.at(-1)).toEqual({ method: 'POST', body: { name: { character: 'orb', value: 'Lumirel the Unclouded' }, nameCard: 'ended' } });
    expect(result.current).toEqual({ supported: true, names: { orb: 'Lumirel the Unclouded' }, cardEnded: true, pool: {} });
  });

  it('a refused save says refused and changes nothing; a lost answer says failed', async () => {
    stubFetch((method) => method === 'GET' ? row({ names: { orb: 'Lumirel' } }) : { status: 400, body: { error: 'bad-request', detail: 'name' } });
    const { result } = renderHook(() => useCharacterNames());
    act(() => { initCharacter(); });
    await waitFor(() => expect(result.current.supported).toBe(true));
    let outcome: string | null = null;
    await act(async () => { outcome = await saveCharacterName('orb', 'Lu"mirel'); });
    expect(outcome).toBe('refused');
    expect(result.current.names).toEqual({ orb: 'Lumirel' });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
    await act(async () => { outcome = await saveCharacterName('orb', 'Iolenne'); });
    expect(outcome).toBe('failed');
    expect(result.current.names).toEqual({ orb: 'Lumirel' });
  });

  it('"Not now" posts the card end alone', async () => {
    stubFetch((method) => method === 'GET' ? row() : row({ nameCardEnded: true }));
    const { result } = renderHook(() => useCharacterNames());
    act(() => { initCharacter(); });
    await waitFor(() => expect(result.current.supported).toBe(true));
    await act(async () => { await endNameCard(); });
    expect(calls.at(-1)).toEqual({ method: 'POST', body: { nameCard: 'ended' } });
    expect(result.current.cardEnded).toBe(true);
  });
});

describe('the name pool in the store (delegated rulings PR 13, plan Task 9)', () => {
  const POOL = {
    'dark-lord': { names: [{ id: 4, name: 'Skarvane the Dread' }, { id: 5, name: 'Kelvane the Dread' }], empty: false },
    orb: { names: [], empty: true },
  };

  it('folds each answer\'s pool: the served names per character, with their ids', async () => {
    stubFetch(() => row({ pool: POOL }));
    const { result } = renderHook(() => useCharacterNames());
    act(() => { initCharacter(); });
    await waitFor(() => expect(result.current.supported).toBe(true));
    expect(result.current.pool).toEqual({ 'dark-lord': POOL['dark-lord'].names, orb: [] });
  });

  it('an older server\'s answer, with names but no pool, reads an empty pool', async () => {
    stubFetch(() => row());
    const { result } = renderHook(() => useCharacterNames());
    act(() => { initCharacter(); });
    await waitFor(() => expect(result.current.supported).toBe(true));
    expect(result.current.pool).toEqual({});
  });

  it('only well-formed entries under known characters are read from the wire', async () => {
    stubFetch(() => row({ pool: {
      'dark-lord': { names: [{ id: 4, name: 'Skarvane the Dread' }, { id: 0, name: 'Kelvane' }, { id: 6, name: 'Lu"mirel' }, { id: 7 }, 'x'], empty: false },
      cat: { names: [{ id: 8, name: 'Tom' }], empty: false },
      orb: 'all of them',
    } }));
    const { result } = renderHook(() => useCharacterNames());
    act(() => { initCharacter(); });
    await waitFor(() => expect(result.current.supported).toBe(true));
    expect(result.current.pool).toEqual({ 'dark-lord': [{ id: 4, name: 'Skarvane the Dread' }] });
  });

  it('a name the server\'s answer hook masked no longer parses to itself, so it is dropped (review 4890 F2)', async () => {
    // The masker writes `[REDACTED]` over what it takes for a secret; the name parser refuses a bracket.
    stubFetch(() => row({ pool: {
      'dark-lord': { names: [{ id: 4, name: 'Bearer [REDACTED]' }, { id: 5, name: 'Kelvane the Dread' }], empty: false },
    } }));
    const { result } = renderHook(() => useCharacterNames());
    act(() => { initCharacter(); });
    await waitFor(() => expect(result.current.supported).toBe(true));
    expect(result.current.pool).toEqual({ 'dark-lord': [{ id: 5, name: 'Kelvane the Dread' }] });
  });

  it('a name marked used leaves the pool at once, posts poolUsed with its character, and never comes back, even from a later read', async () => {
    stubFetch(() => row({ pool: POOL }));
    const { result } = renderHook(() => useCharacterNames());
    act(() => { initCharacter(); });
    await waitFor(() => expect(result.current.supported).toBe(true));
    let marked: Promise<unknown> | null = null;
    act(() => { marked = markPoolNameUsed('dark-lord', 4); });
    expect(result.current.pool['dark-lord']).toEqual([{ id: 5, name: 'Kelvane the Dread' }]);
    await act(async () => { await marked; });
    expect(calls.at(-1)).toEqual({ method: 'POST', body: { poolUsed: { id: 4, character: 'dark-lord' } } });
    // The stub still answers the old pool, as a read answered before the mark's effect would: the used name stays out.
    expect(result.current.pool['dark-lord']).toEqual([{ id: 5, name: 'Kelvane the Dread' }]);
  });

  it('a refused mark (unknown-pool-name) keeps the name out of the pool', async () => {
    stubFetch((method) => method === 'GET' ? row({ pool: POOL }) : { status: 409, body: { error: 'unknown-pool-name' } });
    const { result } = renderHook(() => useCharacterNames());
    act(() => { initCharacter(); });
    await waitFor(() => expect(result.current.supported).toBe(true));
    let outcome: unknown = null;
    await act(async () => { outcome = await markPoolNameUsed('dark-lord', 5); });
    expect(outcome).toBe('refused');
    expect(result.current.pool['dark-lord']).toEqual([{ id: 4, name: 'Skarvane the Dread' }]);
  });
});
