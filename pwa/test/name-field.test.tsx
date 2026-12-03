// The name field, its die, its Save, and the one-time "Meet your Overlord" card (delegated rulings PR 1; plan
// `2026-12-03-dr-naming.md` Tasks 6 and 7). `fetch` is stubbed; neutral names only, the repository is public.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import type { Character } from '../../shared/face';
import { listNames } from '../../shared/faceNames';
import type { DesignationView } from '../../shared/overlord-designation';
import { NAME_CARD_WORDS, NAME_FIELD_WORDS, nameCardShown, speakerName } from '../src/fleet/characterWords';
import { initCharacter, resetCharacterForTests } from '../src/lib/character';
import { NameField, NameSave } from '../src/overlord/NameField';
import { NameCard } from '../src/overlord/ThroneParts';
import { useOverlordStore } from '../src/stores/overlord';

type Reply = { status: number; body: unknown };
const posts: unknown[] = [];
function stubFetch(answer: (method: string, body: unknown) => Reply): void {
  vi.stubGlobal('fetch', vi.fn(async (_input: unknown, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    if (method === 'POST') posts.push(body);
    const r = answer(method, body);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  }));
}
const face = (over: Record<string, unknown> = {}): Reply =>
  ({ status: 200, body: { character: 'dark-lord', updatedAt: 1, names: {}, nameCardEnded: false, ...over } });

beforeEach(() => { resetCharacterForTests(); localStorage.clear(); posts.length = 0; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

function Host({ character, start = '' }: { readonly character: Character; readonly start?: string }): ReactNode {
  const [value, setValue] = useState(start);
  return <NameField character={character} value={value} onValue={setValue} />;
}
const field = (): HTMLInputElement => screen.getByLabelText(NAME_FIELD_WORDS.label);
const die = (): HTMLElement => screen.getByRole('button', { name: NAME_FIELD_WORDS.die });
const note = (): HTMLElement => document.querySelector<HTMLElement>('.name-field-note[data-name-source]')!;

describe('the name field', () => {
  it('is a labelled text field with a die named for what it does, and the typed sentence under it', () => {
    render(<Host character="orb" />);
    expect(field().tagName).toBe('INPUT');
    expect(die()).toBeTruthy();
    expect(note().textContent).toBe(NAME_FIELD_WORDS.typeOrRoll);
    expect(note().dataset.nameSource).toBe('typed');
  });

  it.each(['orb', 'dark-lord'] as const)('%s: each roll is from its own list and never the name already in the field', (c) => {
    render(<Host character={c} />);
    const list = new Set(listNames(c));
    let last = field().value;
    for (let i = 0; i < 60; i++) {
      fireEvent.click(die());
      const now = field().value;
      expect(list.has(now), `"${now}" is on the list`).toBe(true);
      expect(now, 'the die never answers the name in the field').not.toBe(last);
      last = now;
    }
    expect(note().textContent).toBe(NAME_FIELD_WORDS.rolledFrom(c));
    expect(note().dataset.nameSource).toBe('list');
  });

  it('typing after a roll says typed again, and the die tumbles a moment', () => {
    vi.useFakeTimers();
    try {
      render(<Host character="orb" />);
      fireEvent.click(die());
      expect(die().hasAttribute('data-tumbling')).toBe(true);
      act(() => { vi.advanceTimersByTime(1000); });
      expect(die().hasAttribute('data-tumbling')).toBe(false);
      fireEvent.change(field(), { target: { value: 'Iolenne' } });
      expect(note().dataset.nameSource).toBe('typed');
      expect(note().textContent).toBe(NAME_FIELD_WORDS.typeOrRoll);
    } finally { vi.useRealTimers(); }
  });

  it('the rolled-from sentence names the character in running text', () => {
    expect(NAME_FIELD_WORDS.rolledFrom('orb')).toBe("Rolled from the Orb's list");
    expect(NAME_FIELD_WORDS.rolledFrom('dark-lord')).toBe("Rolled from the Dark Lord's list");
  });
});

describe('the field with its own Save', () => {
  it('Save stays off until the name changes, refuses a name the parser refuses before sending, and saves a good one', async () => {
    stubFetch((method, body) => method === 'GET' ? face({ names: { orb: 'Lumirel' } })
      : face({ names: { orb: (body as { name: { value: string } }).name.value } }));
    act(() => { initCharacter(); });
    await waitFor(() => expect(posts).toHaveLength(0));
    render(<NameSave character="orb" saved="Lumirel" />);
    const save = (): HTMLButtonElement => screen.getByRole('button', { name: NAME_FIELD_WORDS.save });
    expect(save().disabled, 'unchanged').toBe(true);
    fireEvent.change(field(), { target: { value: 'Lu<mirel>' } });
    expect(save().disabled, 'refused before sending').toBe(true);
    expect(screen.getByRole('alert').textContent).toBe(NAME_FIELD_WORDS.refused);
    fireEvent.change(field(), { target: { value: "Iolenne O'Vale" } });
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(NAME_FIELD_WORDS.saved));
    expect(posts).toEqual([{ name: { character: 'orb', value: "Iolenne O'Vale" } }]);
  });

  it('a server refusal and a lost answer each say so', async () => {
    let fail: 'refuse' | 'throw' = 'refuse';
    vi.stubGlobal('fetch', vi.fn(async (_i: unknown, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') return new Response(JSON.stringify(face().body), { status: 200 });
      if (fail === 'throw') throw new TypeError('network');
      return new Response(JSON.stringify({ error: 'bad-request', detail: 'name' }), { status: 400 });
    }));
    render(<NameSave character="orb" saved="" />);
    fireEvent.change(field(), { target: { value: 'Iolenne' } });
    fireEvent.click(screen.getByRole('button', { name: NAME_FIELD_WORDS.save }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(NAME_FIELD_WORDS.refused));
    fail = 'throw';
    fireEvent.click(screen.getByRole('button', { name: NAME_FIELD_WORDS.save }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(NAME_FIELD_WORDS.failed));
  });
});

const BOUND: DesignationView = {
  bound: { sessionId: 'lane-a-overlord', generation: 'g1' }, pending: null, term: 1, designatedTerm: 1, model: 'opus',
  accountPools: { pools: ['pool-a'], untagged: false }, pastIds: [], actor: 'operator', lastAttempt: null, stopsOwed: [],
};
function designate(bound: boolean): void {
  act(() => useOverlordStore.setState({ designation: { state: 'answered', at: 1, value: bound ? BOUND : null } }));
}
const card = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-throne-name-card]');

describe('"Meet your Overlord", the one-time card', () => {
  it('the decider: only on a server that keeps names, before the end, once designated, and while the character is unnamed', () => {
    const open = { supported: true, names: {}, cardEnded: false };
    expect(nameCardShown(open, 'orb', true)).toBe(true);
    expect(nameCardShown({ ...open, supported: false }, 'orb', true), 'an older server').toBe(false);
    expect(nameCardShown({ ...open, cardEnded: true }, 'orb', true), 'ended').toBe(false);
    expect(nameCardShown(open, 'orb', false), 'not designated: the Start form asks').toBe(false);
    expect(nameCardShown({ ...open, names: { orb: 'Lumirel' } }, 'orb', true), 'named in Settings first').toBe(false);
    expect(nameCardShown({ ...open, names: { 'dark-lord': 'Skarvex' } }, 'orb', true), 'the other one named').toBe(true);
  });

  it('draws once designated, Save sends the name and the end together, and it does not return', async () => {
    stubFetch((method, body) => method === 'GET' ? face()
      : face({ names: { 'dark-lord': (body as { name: { value: string } }).name.value }, nameCardEnded: true }));
    designate(true);
    act(() => { initCharacter(); });
    render(<NameCard />);
    await waitFor(() => expect(card()).not.toBeNull());
    expect(card()!.getAttribute('aria-label')).toBe(NAME_CARD_WORDS.title);
    fireEvent.change(field(), { target: { value: 'Skarvex the Unbowed' } });
    fireEvent.click(screen.getByRole('button', { name: NAME_FIELD_WORDS.save }));
    await waitFor(() => expect(card()).toBeNull());
    expect(posts).toEqual([{ name: { character: 'dark-lord', value: 'Skarvex the Unbowed' }, nameCard: 'ended' }]);
  });

  it('"Not now" sends the end alone, and the card goes', async () => {
    stubFetch((method) => method === 'GET' ? face() : face({ nameCardEnded: true }));
    designate(true);
    act(() => { initCharacter(); });
    render(<NameCard />);
    await waitFor(() => expect(card()).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: NAME_CARD_WORDS.notNow }));
    await waitFor(() => expect(card()).toBeNull());
    expect(posts).toEqual([{ nameCard: 'ended' }]);
  });

  it('an ended card, an older server and an undesignated Overlord draw nothing', async () => {
    stubFetch(() => face({ nameCardEnded: true }));
    designate(true);
    act(() => { initCharacter(); });
    const { unmount } = render(<NameCard />);
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    await act(async () => {});
    expect(card()).toBeNull();
    unmount();
    resetCharacterForTests();
    stubFetch(() => ({ status: 200, body: { character: 'orb', updatedAt: 1 } }));
    act(() => { initCharacter(); });
    render(<NameCard />);
    await act(async () => {});
    expect(card(), 'older server').toBeNull();
    cleanup();
    resetCharacterForTests();
    stubFetch(() => face());
    designate(false);
    act(() => { initCharacter(); });
    render(<NameCard />);
    await act(async () => {});
    expect(card(), 'not designated').toBeNull();
  });
});

describe('the speaker name', () => {
  it('is the saved name, else today\'s words', () => {
    expect(speakerName('orb', { orb: 'Lumirel' }, 'The Overlord')).toBe('Lumirel');
    expect(speakerName('orb', { 'dark-lord': 'Skarvex' }, 'The Overlord')).toBe('The Overlord');
  });
});
