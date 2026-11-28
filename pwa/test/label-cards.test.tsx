// The label cards on Waiting on you (Overlord W2, the label queue, the console piece; plan w2-label-queue.md Task 6): the client's
// two calls at the adapter, and the section, alone and mounted on the Waiting screen. Neutral names only: the repository is public.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CardView, LabelAnswer, LabelCardsAnswer } from '../../shared/labelQueue';
import { api, createApi } from '../src/lib/api';
import { clearAuthLost } from '../src/lib/auth';
import { LabelCards, type LabelDoors } from '../src/labels/LabelCards';
import { LABEL_REFUSAL_TEXT, LABEL_WORDS, type LabelRead, type LabelSend } from '../src/labels/labelWords';
import { WaitingScreen } from '../src/ledgers/WaitingScreen';
import { NOW, itemView, waitingView } from './ledgersFixture';

afterEach(() => { cleanup(); clearAuthLost(); vi.restoreAllMocks(); });

const card = (id: number, over: Partial<CardView> = {}): CardView => ({
  id, row: 'relay.method', question: `Question ${id}: was this the right way to relay it?`,
  fields: [{ name: 'Request', quoted: true, text: `Please check build ${id}.` }, { name: 'Sessions', quoted: false, text: ['lane-a', 'lane-b'] }],
  answers: ['yes', 'no', 'not-sure'], pickedAt: 1_000 + id, week: '2026-W48', ...over,
});
/** A read as the route builds it: every card it shows is in `open` (drawn, held back or skipped), so no case sends a read the
 *  route cannot send. */
const cardsAnswer = (cards: readonly CardView[], over: Partial<Omit<LabelCardsAnswer, 'open' | 'cards'>> = {}): LabelCardsAnswer => {
  const a = { ok: true as const, cards: [...cards], heldBack: 0, pickedThisWeek: cards.length, week: '2026-W48', skipped: { absent: 0, unmeasured: 0, noReader: 0 }, ...over };
  return { ...a, open: a.cards.length + a.heldBack + a.skipped.absent + a.skipped.unmeasured + a.skipped.noReader };
};
const reads = (cards: readonly CardView[], over: Partial<Omit<LabelCardsAnswer, 'open' | 'cards'>> = {}): LabelRead => ({ kind: 'cards', answer: cardsAnswer(cards, over) });
const cardsFrom = (first: number, last: number): CardView[] => Array.from({ length: last - first + 1 }, (_, i) => card(first + i));

/** Doors whose reads answer in turn (the last repeats) and whose sends answer `send`. */
function doors(readSeq: readonly LabelRead[], send: (id: number, a: LabelAnswer) => Promise<LabelSend> = async () => ({ kind: 'answered', changed: true })) {
  let i = 0;
  const read = vi.fn(async () => readSeq[Math.min(i++, readSeq.length - 1)]!);
  const sendFn = vi.fn(send);
  return { read, send: sendFn, doors: { read, send: sendFn } satisfies LabelDoors };
}
/** Doors whose every read is held open until the case lets it land, in any order. */
function heldDoors(send: (id: number, a: LabelAnswer) => Promise<LabelSend> = async () => ({ kind: 'answered', changed: true })) {
  const pending: ((r: LabelRead) => void)[] = [];
  const read = vi.fn(() => new Promise<LabelRead>((res) => { pending.push(res); }));
  const sendFn = vi.fn(send);
  const land = async (i: number, r: LabelRead): Promise<void> => { await act(async () => { pending[i]!(r); }); };
  return { read, send: sendFn, land, doors: { read, send: sendFn } satisfies LabelDoors };
}
const focus = async (): Promise<void> => { await act(async () => { window.dispatchEvent(new Event('focus')); }); };
const section = (): HTMLElement | null => document.querySelector('.lq');
const cardEl = (id: number): HTMLElement | null => document.querySelector(`[data-card="${id}"]`);
const buttonsOf = (id: number): HTMLButtonElement[] => [...cardEl(id)!.querySelectorAll('button')];

describe('the client\'s two calls keep every distinction the doors make', () => {
  const answer = (status: number, body: unknown): Response =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchOf = (status: number, body: unknown) => vi.fn(async (_path: string, _init?: RequestInit) => answer(status, body));

  it('the read asks GET /api/labels and answers the cards', async () => {
    const f = fetchOf(200, cardsAnswer([card(1)]));
    await expect(createApi(f as unknown as typeof fetch).fetchLabelCards()).resolves.toEqual(reads([card(1)]));
    expect(f.mock.calls[0]![0]).toBe('/api/labels');
    expect(f.mock.calls[0]![1]?.method ?? 'GET').toBe('GET');
  });

  it('no cards, no label doors here, sign-in is off and could not read are four different values', async () => {
    const got = [
      await createApi(fetchOf(200, cardsAnswer([])) as unknown as typeof fetch).fetchLabelCards(),
      await createApi(fetchOf(404, { error: 'Not Found' }) as unknown as typeof fetch).fetchLabelCards(),
      await createApi(fetchOf(501, { ok: false, error: 'auth-off' }) as unknown as typeof fetch).fetchLabelCards(),
      await createApi(vi.fn(async () => { throw new TypeError('offline'); }) as unknown as typeof fetch).fetchLabelCards(),
      await createApi(fetchOf(200, 'not json') as unknown as typeof fetch).fetchLabelCards(),
    ];
    expect(got).toEqual([reads([]), { kind: 'no-doors' }, { kind: 'refused', word: 'auth-off' }, { kind: 'no-answer' }, { kind: 'unreadable', status: 200 }]);
  });

  it('a 401 is the unauthenticated refusal, not a throw', async () => {
    await expect(createApi(fetchOf(401, { ok: false, error: 'unauthenticated' }) as unknown as typeof fetch).fetchLabelCards())
      .resolves.toEqual({ kind: 'refused', word: 'unauthenticated' });
  });

  it('the answer posts its body to the card\'s own path and reads every answer', async () => {
    const f = fetchOf(200, { ok: true, changed: true });
    await expect(createApi(f as unknown as typeof fetch).sendLabelAnswer(7, { option: 'prog-a' })).resolves.toEqual({ kind: 'answered', changed: true });
    expect(f.mock.calls[0]![0]).toBe('/api/labels/7');
    expect(f.mock.calls[0]![1]).toMatchObject({ method: 'POST' });
    expect(JSON.parse(String(f.mock.calls[0]![1]!.body))).toEqual({ answer: { option: 'prog-a' } });
    await expect(createApi(fetchOf(409, { ok: false, error: 'row-changed' }) as unknown as typeof fetch).sendLabelAnswer(7, 'yes'))
      .resolves.toEqual({ kind: 'refused', word: 'row-changed' });
    await expect(createApi(vi.fn(async () => { throw new TypeError('offline'); }) as unknown as typeof fetch).sendLabelAnswer(7, 'yes'))
      .resolves.toEqual({ kind: 'no-answer' });
  });
});

describe('the section', () => {
  it('a fresh box, with no card open, draws nothing', async () => {
    const d = doors([reads([])]);
    render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(d.read).toHaveBeenCalledTimes(1));
    expect(section()).toBeNull();
  });

  it('an older server with no label doors draws nothing at all, and no error', async () => {
    const d = doors([{ kind: 'no-doors' }]);
    const { container } = render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(d.read).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(container.innerHTML).toBe('');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the read refusing with auth-off draws nothing (the coordinator\'s ruling for this piece)', async () => {
    const d = doors([{ kind: 'refused', word: 'auth-off' }]);
    const { container } = render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(d.read).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(container.innerHTML).toBe('');
  });

  it('a card: the question, the fields in order, quoted text set apart, a list as a list, the answers in order, then Not sure', async () => {
    const choice = card(2, {
      row: 'programme.pick', question: 'Which programme should take it?',
      fields: [{ name: 'Asked', quoted: true, text: 'Can someone take this?' }, { name: 'Ids', quoted: false, text: ['12', '13'] }, { name: 'Kind', quoted: false, text: 'relay' }],
      answers: [{ option: 'prog-b' }, { option: 'prog-a' }, 'none', 'not-sure'],
    });
    render(<LabelCards collapsed={false} doors={doors([reads([choice])]).doors} />);
    const el = await waitFor(() => { const c = cardEl(2); expect(c).not.toBeNull(); return c!; });
    expect(el.querySelector('.lq-q')!.textContent).toBe('Which programme should take it?');
    expect([...el.querySelectorAll('.lq-fname')].map((n) => n.textContent)).toEqual(['Asked', 'Ids', 'Kind']);
    expect(el.querySelector('blockquote')!.textContent).toBe('Can someone take this?');
    expect([...el.querySelectorAll('.lq-list li')].map((n) => n.textContent)).toEqual(['12', '13']);
    expect(buttonsOf(2).map((b) => b.textContent)).toEqual(['prog-b', 'prog-a', 'None of these', 'Not sure']);
    expect(screen.getByText(LABEL_WORDS.title(1))).toBeTruthy();
  });

  it('one tap answers: the answer is sent once, the card leaves, and the section reads again', async () => {
    const d = doors([reads([card(1), card(2)]), reads([card(2)])]);
    render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(cardEl(1)).not.toBeNull());
    fireEvent.click(within(cardEl(1)!).getByText('Yes'));
    await waitFor(() => expect(cardEl(1)).toBeNull());
    expect(d.send.mock.calls).toEqual([[1, 'yes']]);
    await waitFor(() => expect(d.read).toHaveBeenCalledTimes(2));
    expect(cardEl(2)).not.toBeNull();
  });

  it('while an answer is in flight the card\'s buttons are held, and a second tap sends nothing', async () => {
    let finish: (s: LabelSend) => void = () => {};
    const d = doors([reads([card(1)])], () => new Promise<LabelSend>((res) => { finish = res; }));
    render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(cardEl(1)).not.toBeNull());
    // Two taps inside one batch, before the held buttons are drawn: only the in-flight guard stops the second.
    const yes = within(cardEl(1)!).getByText('Yes');
    act(() => { yes.click(); yes.click(); });
    expect(d.send).toHaveBeenCalledTimes(1);
    fireEvent.click(within(cardEl(1)!).getByText('No'));
    fireEvent.click(within(cardEl(1)!).getByText('Yes'));
    expect(d.send).toHaveBeenCalledTimes(1);
    expect(buttonsOf(1).every((b) => b.disabled)).toBe(true);
    await act(async () => { finish({ kind: 'refused', word: 'write-failed' }); });
    expect(buttonsOf(1).every((b) => !b.disabled)).toBe(true);
  });

  it('a card already closed elsewhere leaves quietly', async () => {
    const d = doors([reads([card(1)]), reads([])], async () => ({ kind: 'answered', changed: false }));
    render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(cardEl(1)).not.toBeNull());
    fireEvent.click(within(cardEl(1)!).getByText('No'));
    await waitFor(() => expect(cardEl(1)).toBeNull());
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('row-changed and not-found remove the card and say why', async () => {
    for (const word of ['row-changed', 'not-found'] as const) {
      const d = doors([reads([card(1), card(2)]), reads([card(2)])], async () => ({ kind: 'refused', word }));
      render(<LabelCards collapsed={false} doors={d.doors} />);
      await waitFor(() => expect(cardEl(1)).not.toBeNull());
      fireEvent.click(within(cardEl(1)!).getByText('Yes'));
      await waitFor(() => expect(cardEl(1)).toBeNull());
      expect(screen.getByText(LABEL_REFUSAL_TEXT[word])).toBeTruthy();
      cleanup();
    }
  });

  it('any other refusal keeps the card and says why on it', async () => {
    for (const s of [{ kind: 'refused', word: 'write-failed' }, { kind: 'refused', word: 'bad-request' }, { kind: 'refused', word: 'unavailable' },
      { kind: 'no-answer' }, { kind: 'unreadable', status: 502 }] as const) {
      const d = doors([reads([card(1)])], async () => s);
      render(<LabelCards collapsed={false} doors={d.doors} />);
      await waitFor(() => expect(cardEl(1)).not.toBeNull());
      fireEvent.click(within(cardEl(1)!).getByText('Yes'));
      const said = await waitFor(() => within(cardEl(1)!).getByRole('alert'));
      expect(said.textContent).toBe(s.kind === 'refused' ? LABEL_REFUSAL_TEXT[s.word] : s.kind === 'no-answer' ? LABEL_WORDS.noAnswer : LABEL_WORDS.unreadable(502));
      expect(d.read).toHaveBeenCalledTimes(1);
      cleanup();
    }
  });

  it('auth-off on an answer: the card stays with the dark text, no card keeps a button, and the next read draws nothing', async () => {
    const d = doors([reads([card(1), card(2)]), { kind: 'refused', word: 'auth-off' }], async () => ({ kind: 'refused', word: 'auth-off' }));
    render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(cardEl(1)).not.toBeNull());
    fireEvent.click(within(cardEl(1)!).getByText('Yes'));
    await waitFor(() => expect(within(cardEl(1)!).getByText(LABEL_REFUSAL_TEXT['auth-off'])).toBeTruthy());
    expect(section()!.querySelectorAll('button')).toHaveLength(0);
    expect(cardEl(2)).not.toBeNull();
    expect(d.read).toHaveBeenCalledTimes(1);
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(section()).toBeNull());
  });

  it('the read refusing with auth-off while cards are shown draws nothing, never the dark text (call 2068)', async () => {
    const d = doors([reads([card(1)]), { kind: 'refused', word: 'auth-off' }]);
    render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(cardEl(1)).not.toBeNull());
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(section()).toBeNull());
    expect(screen.queryByText(LABEL_REFUSAL_TEXT['auth-off'])).toBeNull();
  });

  it('cards held back are said in one sentence, and come in after a drawn card is answered', async () => {
    const d = doors([reads(cardsFrom(1, 10), { heldBack: 2 }), reads(cardsFrom(2, 11), { heldBack: 1 })]);
    render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(screen.getByText(LABEL_WORDS.heldBack(2))).toBeTruthy());
    expect(screen.getByText(LABEL_WORDS.title(12))).toBeTruthy();
    fireEvent.click(within(cardEl(1)!).getByText('Yes'));
    await waitFor(() => expect(cardEl(11)).not.toBeNull());
    expect(cardEl(1)).toBeNull();
    expect(screen.queryByText(LABEL_WORDS.heldBack(2))).toBeNull();
    expect(screen.getByText(LABEL_WORDS.heldBack(1))).toBeTruthy();
    expect(screen.getByText(LABEL_WORDS.title(11))).toBeTruthy();
  });

  it('cards the server could not read are one quiet sentence; absent and no-reader cards say nothing and leave the count', async () => {
    render(<LabelCards collapsed={false} doors={doors([reads([card(1)], { skipped: { absent: 2, unmeasured: 1, noReader: 3 } })]).doors} />);
    await waitFor(() => expect(screen.getByText(LABEL_WORDS.unmeasured(1))).toBeTruthy());
    expect(screen.getByText(LABEL_WORDS.title(2))).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(section()!.textContent).not.toMatch(/absent|no-reader|noReader/);
  });

  it('a read whose cards were all skipped as absent draws nothing, not even the title', async () => {
    const d = doors([reads([], { skipped: { absent: 2, unmeasured: 0, noReader: 0 } })]);
    const { container } = render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(d.read).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(container.innerHTML).toBe('');
  });

  it('an older read that lands after a newer one draws nothing of its own', async () => {
    const d = heldDoors();
    render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(d.read).toHaveBeenCalledTimes(1));
    await focus();
    expect(d.read).toHaveBeenCalledTimes(2);
    await d.land(1, reads([card(2)]));
    expect(cardEl(2)).not.toBeNull();
    await d.land(0, reads([card(1)]));
    expect(cardEl(1)).toBeNull();
    expect(cardEl(2)).not.toBeNull();
  });

  it('an answered card is gone while the read after it is still open', async () => {
    const d = heldDoors();
    render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(d.read).toHaveBeenCalledTimes(1));
    await d.land(0, reads([card(1), card(2)]));
    fireEvent.click(within(cardEl(1)!).getByText('Yes'));
    await waitFor(() => expect(d.read).toHaveBeenCalledTimes(2));
    expect(cardEl(1)).toBeNull();
    expect(cardEl(2)).not.toBeNull();
  });

  it('an older read still in flight that carries an answered card does not bring it back', async () => {
    const d = heldDoors();
    render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(d.read).toHaveBeenCalledTimes(1));
    await d.land(0, reads([card(1), card(2)]));
    await focus();
    expect(d.read).toHaveBeenCalledTimes(2);
    fireEvent.click(within(cardEl(1)!).getByText('Yes'));
    await waitFor(() => expect(d.read).toHaveBeenCalledTimes(3));
    await d.land(1, reads([card(1), card(2)]));
    expect(cardEl(1)).toBeNull();
    expect(cardEl(2)).not.toBeNull();
    await d.land(2, reads([card(2)]));
    expect(cardEl(1)).toBeNull();
    expect(cardEl(2)).not.toBeNull();
  });

  it('after sign-in returns, a read of cards brings the buttons back without the sign-in sentence', async () => {
    const d = doors([reads([card(1), card(2)])], async () => ({ kind: 'refused', word: 'auth-off' }));
    render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(cardEl(1)).not.toBeNull());
    fireEvent.click(within(cardEl(1)!).getByText('Yes'));
    await waitFor(() => expect(within(cardEl(1)!).getByText(LABEL_REFUSAL_TEXT['auth-off'])).toBeTruthy());
    await focus();
    await waitFor(() => expect(buttonsOf(1).length).toBeGreaterThan(0));
    expect(screen.queryByText(LABEL_REFUSAL_TEXT['auth-off'])).toBeNull();
  });

  it('a sentence about a card that left never draws the section by itself', async () => {
    const d = doors([reads([card(1)]), reads([])], async () => ({ kind: 'refused', word: 'row-changed' }));
    const { container } = render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(cardEl(1)).not.toBeNull());
    fireEvent.click(within(cardEl(1)!).getByText('Yes'));
    await waitFor(() => expect(d.read).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(container.innerHTML).toBe('');
  });

  it('a card the server still lists after its row-changed answer is drawn as the server says, without its old sentence', async () => {
    const d = doors([reads([card(1), card(2)])], async () => ({ kind: 'refused', word: 'row-changed' }));
    render(<LabelCards collapsed={false} doors={d.doors} />);
    await waitFor(() => expect(cardEl(1)).not.toBeNull());
    fireEvent.click(within(cardEl(1)!).getByText('Yes'));
    await waitFor(() => expect(d.read).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(cardEl(1)).not.toBeNull());
    expect(screen.queryByText(LABEL_REFUSAL_TEXT['row-changed'])).toBeNull();
    expect(buttonsOf(1).every((b) => !b.disabled)).toBe(true);
  });

  it('a marker planted in a card\'s fields or beside them is drawn only as the field\'s own quoted text', async () => {
    const MARKS = ['MARK-P-0.973', 'MARK-BAND-VL', 'MARK-AT-3', 'MARK-SAID-YES'];
    const planted = {
      ...card(1, { fields: MARKS.map((m, i) => ({ name: `Field ${i}`, quoted: true, text: `Quoted ${m}` })) }),
      verdict: 'MARK-SAID-NO', p: 0.12345, band: 'MARK-BAND-UL', line: 'MARK-AT-9', model: { verdict: 'MARK-SAID-NO' },
    } as CardView;
    const { container } = render(<LabelCards collapsed={false} doors={doors([reads([planted])]).doors} />);
    await waitFor(() => expect(cardEl(1)).not.toBeNull());
    for (const m of MARKS) {
      const quotes = [...container.querySelectorAll('blockquote')].filter((q) => q.textContent!.includes(m));
      expect(quotes.map((q) => q.textContent)).toEqual([`Quoted ${m}`]);
      // Nowhere else: the marker's only text node sits in its own field's quote.
      expect(container.textContent!.split(m)).toHaveLength(2);
      expect(container.innerHTML.split(m)).toHaveLength(2);
    }
    for (const gone of ['MARK-SAID-NO', '0.12345', 'MARK-BAND-UL', 'MARK-AT-9']) expect(container.innerHTML).not.toContain(gone);
  });

  it('collapsed while the operator\'s own items are open, open when none are, and folded again when one comes back', async () => {
    const d = doors([reads([card(1)])]);
    const { rerender } = render(<LabelCards collapsed doors={d.doors} />);
    await waitFor(() => expect(section()).not.toBeNull());
    expect((section() as HTMLDetailsElement).open).toBe(false);
    rerender(<LabelCards collapsed={false} doors={d.doors} />);
    expect((section() as HTMLDetailsElement).open).toBe(true);
    rerender(<LabelCards collapsed doors={d.doors} />);
    expect((section() as HTMLDetailsElement).open).toBe(false);
  });

  it('keeps no timer: it reads on mount, when the page is shown again and on focus, and at no other time', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const d = doors([reads([card(1)])]);
      render(<LabelCards collapsed={false} doors={d.doors} />);
      await waitFor(() => expect(d.read).toHaveBeenCalledTimes(1));
      await act(async () => { await vi.advanceTimersByTimeAsync(3_600_000); });
      expect(d.read).toHaveBeenCalledTimes(1);
      await act(async () => { window.dispatchEvent(new Event('focus')); });
      expect(d.read).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('on Waiting on you', () => {
  const mount = (items: ReturnType<typeof itemView>[]) =>
    render(<WaitingScreen view={waitingView({ items })} sessions={[]} runs={[]} now={NOW} onOpenItem={vi.fn()} onOpenSession={vi.fn()} />);

  it('the section follows the operator\'s own items, never above them, collapsed while one is open', async () => {
    vi.spyOn(api, 'fetchLabelCards').mockResolvedValue(reads([card(1)]));
    mount([itemView({ id: 5, program: 'prog-a', title: 'A blocking thing', neededBy: 'blocking' })]);
    const sec = await waitFor(() => { const s = section(); expect(s).not.toBeNull(); return s!; });
    const item = document.querySelector('[data-item="5"]')!;
    expect(item.compareDocumentPosition(sec) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((sec as HTMLDetailsElement).open).toBe(false);
  });

  it('with nothing else waiting the section is open, after the empty sentence', async () => {
    vi.spyOn(api, 'fetchLabelCards').mockResolvedValue(reads([card(1)]));
    mount([]);
    const sec = await waitFor(() => { const s = section(); expect(s).not.toBeNull(); return s!; });
    expect((sec as HTMLDetailsElement).open).toBe(true);
    const empty = screen.getByText('Nothing needs you.');
    expect(empty.compareDocumentPosition(sec) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('an answer goes through the console\'s own client', async () => {
    vi.spyOn(api, 'fetchLabelCards').mockResolvedValue(reads([card(1)]));
    const sent = vi.spyOn(api, 'sendLabelAnswer').mockResolvedValue({ kind: 'answered', changed: true });
    mount([]);
    await waitFor(() => expect(cardEl(1)).not.toBeNull());
    fireEvent.click(within(cardEl(1)!).getByText('Not sure'));
    await waitFor(() => expect(sent).toHaveBeenCalledWith(1, 'not-sure'));
  });

  it('no badge and no count beyond the section\'s own title', async () => {
    vi.spyOn(api, 'fetchLabelCards').mockResolvedValue(reads(cardsFrom(1, 7)));
    mount([]);
    await waitFor(() => expect(section()).not.toBeNull());
    expect(document.body.textContent!.split('(7)')).toHaveLength(2);
  });
});
