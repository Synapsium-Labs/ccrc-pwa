// The name field, its die, its Save, and the one-time "Meet your Overlord" card (delegated rulings PR 1; plan
// `2026-12-03-dr-naming.md` Tasks 6 and 7). `fetch` is stubbed; neutral names only, the repository is public.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { CHARACTER_NAME_MAX, type Character } from '../../shared/face';
import { listNames } from '../../shared/faceNames';
import type { DesignationView } from '../../shared/overlord-designation';
import {
  NAME_CARD_WORDS, NAME_FIELD_WORDS, capNameInput, dieCurrent, isolatedName, nameCardShown, rolledNote, speakerName, startNameToSave,
} from '../src/fleet/characterWords';
import { readyWithName } from '../src/overlord/readinessWords';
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
    // No server answer, so the pool is empty: the list's sentence and the empty pool's (delegated rulings PR 13).
    expect(note().textContent).toBe(rolledNote(c, 'list'));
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

  it('the pool\'s two sentences, as section 4.2 words them (delegated rulings PR 13)', () => {
    expect(rolledNote('dark-lord', 'pool')).toBe('Written for the Dark Lord by the Overlord, not checked against the web');
    expect(rolledNote('orb', 'pool')).toBe('Written for the Orb by the Overlord, not checked against the web');
    expect(rolledNote('dark-lord', 'list')).toBe("Rolled from the Dark Lord's list. Names come from the list until the Overlord writes more");
  });

  // Review 4849 F3: the name in the field is what the parser keeps, so a draft with a space after a listed name is that name,
  // and the die never answers it.
  it('a draft that parses is passed to the die as its parsed value, so a trailing space never rolls the same name', () => {
    const first = listNames('orb')[0]!;
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      render(<Host character="orb" start={`${first} `} />);
      fireEvent.click(die());
      expect(field().value).not.toBe(first);
      expect(field().value).toBe(listNames('orb')[1]);
    } finally { random.mockRestore(); }
    expect(dieCurrent(` ${first} `)).toBe(first);
    expect(dieCurrent('Lu<mirel>'), 'a draft the parser refuses goes as typed').toBe('Lu<mirel>');
  });

  // Review 4849 F8: the sentence that changes on a roll is announced politely.
  it('the sentence under the field is a polite live region', () => {
    render(<Host character="orb" />);
    expect(note().getAttribute('aria-live')).toBe('polite');
  });

  // Review 4849 K1: the field itself shows the parser's refusal, in the same sentence and role as the Save's, and takes no
  // more than the parser's limit.
  it('a draft the parser refuses shows the refusal under the field; an empty one does not', () => {
    render(<Host character="orb" />);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(field(), { target: { value: 'Lu<mirel>' } });
    expect(screen.getByRole('alert').textContent).toBe(NAME_FIELD_WORDS.refused);
    expect(field().getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(field(), { target: { value: '   ' } });
    expect(screen.queryByRole('alert'), 'blank is a clear, not a refusal').toBeNull();
    fireEvent.change(field(), { target: { value: 'Iolenne' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field().hasAttribute('aria-invalid')).toBe(false);
  });

  it('the field takes at most the parser\'s limit, counted in code points', () => {
    render(<Host character="orb" />);
    fireEvent.change(field(), { target: { value: 'b'.repeat(CHARACTER_NAME_MAX + 5) } });
    expect(field().value).toBe('b'.repeat(CHARACTER_NAME_MAX));
    const wide = String.fromCodePoint(0x1d4d0);
    expect(capNameInput(wide.repeat(CHARACTER_NAME_MAX + 1))).toBe(wide.repeat(CHARACTER_NAME_MAX));
    expect(capNameInput('Iolenne')).toBe('Iolenne');
  });

  // Review 4858 F1: the cap measures what the parser measures (NFKC, then the trim), so a draft the parser keeps is never cut.
  it('the cap measures as the parser does: a leading space and an NFD draft of 40 letters are kept whole', () => {
    const forty = 'b'.repeat(CHARACTER_NAME_MAX);
    expect(capNameInput(` ${forty}`), 'a leading space').toBe(` ${forty}`);
    expect(capNameInput(`${forty}  `), 'trailing spaces').toBe(`${forty}  `);
    const nfd = 'é'.repeat(CHARACTER_NAME_MAX); // 80 code points, 40 once NFKC composes them
    expect(capNameInput(nfd), 'an NFD draft').toBe(nfd);
    render(<Host character="orb" />);
    fireEvent.change(field(), { target: { value: ` ${forty}` } });
    expect(field().value).toBe(` ${forty}`);
  });

  it('past the measure, the cut falls between letters, never between a letter and its mark', () => {
    const nfd = 'é'.repeat(CHARACTER_NAME_MAX + 1);
    expect(capNameInput(nfd)).toBe('é'.repeat(CHARACTER_NAME_MAX));
    expect(capNameInput(`  ${'b'.repeat(CHARACTER_NAME_MAX + 3)}`)).toBe(`  ${'b'.repeat(CHARACTER_NAME_MAX)}`);
  });

  // Review 4890 F8: the raw text is bounded first, at four times the limit, so a pasted run of whitespace neither makes the cut's
  // walk quadratic nor passes through whole.
  // Review 4898 F5: the exact text kept, so a looser bound or a cut by code unit goes red.
  it('a long run of whitespace is bounded before the cut, inside a draft or at its end', () => {
    const bound = 4 * CHARACTER_NAME_MAX;
    expect(capNameInput(`a${' '.repeat(50_000)}${'b'.repeat(50)}`)).toBe(`a${' '.repeat(bound - 1)}`);
    expect(capNameInput(`a${' '.repeat(200_000)}`)).toBe(`a${' '.repeat(bound - 1)}`);
  });

  it('the bound keeps a decomposed letter whole: a letter whose mark would fall past it is left out with its mark', () => {
    const bound = 4 * CHARACTER_NAME_MAX;
    // Leading spaces (the parser trims them, so the measure stays short and the cut after the bound keeps what the bound kept),
    // then "a" one code point short of the bound, then an e and its combining acute (two code points) across it, then more.
    const raw = `${' '.repeat(bound - 2)}aé${'b'.repeat(50)}`;
    expect([...raw].slice(0, bound).join('').endsWith('ae')).toBe(true);
    expect(capNameInput(raw)).toBe(`${' '.repeat(bound - 2)}a`);
  });

  // Review 4858 F2: the rolled sentence is derived from the rolled value, so a value set from outside the field (a re-seed of
  // the saved name, a switch of character) clears it.
  it('a re-seed from outside after a roll says typed again', () => {
    function Seeder(): ReactNode {
      const [value, setValue] = useState('');
      return (<>
        <NameField character="orb" value={value} onValue={setValue} />
        <button type="button" onClick={() => setValue('Iolenne')}>reseed</button>
      </>);
    }
    render(<Seeder />);
    fireEvent.click(die());
    expect(note().dataset.nameSource).toBe('list');
    fireEvent.click(screen.getByRole('button', { name: 'reseed' }));
    expect(field().value).toBe('Iolenne');
    expect(note().dataset.nameSource).toBe('typed');
    expect(note().textContent).toBe(NAME_FIELD_WORDS.typeOrRoll);
  });
});

// Review 4849 F2: the Start form saves a name only on a Start that answered done, on a server that keeps names, and only a
// name the parser keeps.
describe('what the Start form saves', () => {
  it('only a parsed name, only after done, only where names are kept', () => {
    expect(startNameToSave('done', true, ' Skarvex ')).toBe('Skarvex');
    expect(startNameToSave('refused', true, 'Skarvex'), 'a refused Start').toBeNull();
    expect(startNameToSave('step-up', true, 'Skarvex'), 'a Start that stopped at the step-up').toBeNull();
    expect(startNameToSave('done', false, 'Skarvex'), 'an older server').toBeNull();
    expect(startNameToSave('done', true, ''), 'an empty draft').toBeNull();
    expect(startNameToSave('done', true, 'Bob!'), 'a draft the parser refuses').toBeNull();
  });
});

describe('the die and the name pool (delegated rulings PR 13, plan Task 9)', () => {
  const pooled = (names: { id: number; name: string }[]): Reply =>
    face({ pool: { 'dark-lord': { names, empty: names.length === 0 }, orb: { names: [], empty: true } } });
  /** Boot the store over `reply` and let its read settle, so the die sees the folded pool. */
  const boot = async (reply: Reply): Promise<void> => {
    stubFetch(() => reply);
    act(() => { initCharacter(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  };

  it('pool first: the die shows an unused pool name, says the Overlord wrote it, and marks it used as it shows it', async () => {
    await boot(pooled([{ id: 4, name: 'Skarvane the Dread' }]));
    render(<Host character="dark-lord" />);
    fireEvent.click(die());
    expect(field().value).toBe('Skarvane the Dread');
    expect(note().textContent).toBe(rolledNote('dark-lord', 'pool'));
    expect(note().dataset.nameSource).toBe('pool');
    await waitFor(() => expect(posts).toContainEqual({ poolUsed: { id: 4, character: 'dark-lord' } }));
  });

  it('a shown pool name is never shown again: once the pool is spent the die rolls from the list, with its sentence', async () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      await boot(pooled([{ id: 4, name: 'Skarvane the Dread' }, { id: 5, name: 'Kelvane the Dread' }]));
      render(<Host character="dark-lord" />);
      fireEvent.click(die());
      expect(field().value).toBe('Skarvane the Dread');
      fireEvent.click(die());
      expect(field().value).toBe('Kelvane the Dread');
      fireEvent.click(die());
      expect(listNames('dark-lord')).toContain(field().value);
      expect(note().textContent).toBe(rolledNote('dark-lord', 'list'));
      fireEvent.click(die());
      expect(['Skarvane the Dread', 'Kelvane the Dread']).not.toContain(field().value);
      await waitFor(() => expect(posts.filter((p) => typeof p === 'object' && p !== null && 'poolUsed' in p)).toEqual([
        { poolUsed: { id: 4, character: 'dark-lord' } }, { poolUsed: { id: 5, character: 'dark-lord' } },
      ]));
    } finally { random.mockRestore(); }
  });

  it('an empty pool, and an older server\'s answer with no pool, roll from the list and post nothing', async () => {
    for (const reply of [pooled([]), face()]) {
      resetCharacterForTests();
      posts.length = 0;
      await boot(reply);
      render(<Host character="dark-lord" />);
      fireEvent.click(die());
      expect(listNames('dark-lord')).toContain(field().value);
      expect(note().textContent).toBe(rolledNote('dark-lord', 'list'));
      expect(posts).toEqual([]);
      cleanup();
    }
  });

  // Review 4898 F4: the mark carries the field's own character, so an orb pool name is marked for the orb.
  it('an orb pool name is shown by the orb\'s die and marked used for the orb', async () => {
    await boot(face({ pool: { 'dark-lord': { names: [], empty: true }, orb: { names: [{ id: 9, name: 'Lumivane the Bright' }], empty: false } } }));
    render(<Host character="orb" />);
    fireEvent.click(die());
    expect(field().value).toBe('Lumivane the Bright');
    expect(note().dataset.nameSource).toBe('pool');
    await waitFor(() => expect(posts).toContainEqual({ poolUsed: { id: 9, character: 'orb' } }));
  });

  it('another character\'s pool is not this one\'s', async () => {
    await boot(pooled([{ id: 4, name: 'Skarvane the Dread' }]));
    render(<Host character="orb" />);
    await waitFor(() => expect(posts).toEqual([]));
    fireEvent.click(die());
    expect(listNames('orb')).toContain(field().value);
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

  // Review 4849 F9: a name inside a string label is isolated from the words around it, so a right-to-left name never
  // reorders them.
  it('is isolated inside a string label, between a first strong isolate and its pop', () => {
    const fsi = String.fromCodePoint(0x2068);
    const pdi = String.fromCodePoint(0x2069);
    expect(isolatedName('Lumirel')).toBe(`${fsi}Lumirel${pdi}`);
    expect(readyWithName('Lumirel')).toBe(`${fsi}Lumirel${pdi} is ready`);
  });
});
