// The character's names in the console's store (delegated rulings PR 1; plan `2026-12-03-dr-naming.md` Task 5): folded from
// every face answer, kept on the device for the first paint, saved only through the server. `fetch` is stubbed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import {
  CHARACTER_NAMES_STORAGE_KEY, endNameCard, initCharacter, resetCharacterForTests, saveCharacterName, useCharacterNames, useSavedName,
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
    await waitFor(() => expect(result.current).toEqual({ supported: false, names: {}, cardEnded: true }));
  });

  it('a server that keeps names: supported, its names and its card, and the copy written from the answer', async () => {
    stubFetch(() => row({ names: { 'dark-lord': "Zz'Alpha" } }));
    const { result } = renderHook(() => ({ names: useCharacterNames(), saved: useSavedName() }));
    act(() => { initCharacter(); });
    await waitFor(() => expect(result.current.names.supported).toBe(true));
    expect(result.current.names).toEqual({ supported: true, names: { 'dark-lord': "Zz'Alpha" }, cardEnded: false });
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
    expect(result.current).toEqual({ supported: false, names: { 'dark-lord': 'Skarvex' }, cardEnded: true });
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
    expect(result.current).toEqual({ supported: true, names: { orb: 'Lumirel the Unclouded' }, cardEnded: true });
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
