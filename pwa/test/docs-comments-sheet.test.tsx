// Section comments SC4.2: the Comment action, its composer sheet and the list of this console's comments (`docs/comments/`). The
// api and the headings job are spies; nothing here reaches a server. Fixture words only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { DocCommentListRow, DocCommentReceipt } from '../../shared/docComments';
import type { DocPin } from '../../shared/docs';
import { api } from '../src/lib/api';
import { docsRunner } from '../src/lib/markdownRunner';
import type { RenderedHeading } from '../src/lib/renderTree';
import { CommentList } from '../src/docs/comments/CommentList';
import type { ReactNode } from 'react';
import { DocComments, DocCommentsMount } from '../src/docs/comments/DocComments';
import type { FileSlot } from '../src/docs/useDocsVisit';
import { UNREACHABLE } from '../src/docs/comments/commentWire';
import { COMMENT_TEXT, draftKey, draftVersion } from '../src/docs/comments/commentWords';

const COMMIT = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
const PIN: DocPin = { kind: 'committed', commit: COMMIT, servedRef: 'refs/heads/main', section: 'specs', path: 'a.md' };
const H = (line: number, label: string, id: string | null): RenderedHeading => ({ id, level: 2, line, lineEnd: line, label });
const HEADINGS = [H(1, 'Intro', 'intro'), H(5, 'Plan', 'plan')];
const DEST = { ok: true, value: { programme: 'programme-a', coordinator: 'lane-a' } } as const;
const RECEIPT: DocCommentReceipt = { ok: true, id: 7, programme: 'programme-a', sentTo: 'lane-a', at: 1, replay: false };
const ROW: DocCommentListRow = {
  id: 1, project: 'project-a', pin: PIN as DocCommentListRow['pin'], line: 1, lineEnd: 1, level: 2, label: 'Intro', programme: 'programme-a',
  state: 'queued', at: 1, readAt: null, answeredAt: null, erasedAt: null, text: 'first words', answer: null, sentTo: 'lane-a',
  coordinator: 'lane-a', programmeEnded: false,
};

let dest: ReturnType<typeof vi.spyOn>;
let list: ReturnType<typeof vi.spyOn>;
let send: ReturnType<typeof vi.spyOn>;
let notify: ReturnType<typeof vi.spyOn>;
let headings: ReturnType<typeof vi.spyOn>;
const parentKey = vi.fn();

beforeEach(() => {
  parentKey.mockReset();
  dest = vi.spyOn(api, 'docCommentDestination').mockResolvedValue(DEST);
  list = vi.spyOn(api, 'docComments').mockResolvedValue({ ok: true, value: { ok: true, comments: [], more: false } });
  send = vi.spyOn(api, 'sendDocComment').mockResolvedValue({ ok: true, value: RECEIPT });
  notify = vi.spyOn(api, 'renotifyDocComment').mockResolvedValue({ ok: true, value: { ok: true, id: 1, sentTo: 'lane-a', notifiedAt: 2, replay: false } });
  headings = vi.spyOn(docsRunner, 'render').mockResolvedValue({ kind: 'headings', headings: HEADINGS } as never);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

function mount(place: string | null = null, open = true): ReturnType<typeof render> {
  return render(
    <div onKeyDown={parentKey}>
      <DocComments project="project-a" pin={PIN} source={'# Intro\n\n## Plan\n'} place={place} open={open} />
    </div>,
  );
}

/** Mounts, waits for the destination, taps Comment, and waits for the sheet. */
async function openComposer(place: string | null = null): Promise<void> {
  mount(place);
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
  await screen.findByText('Comment on this section');
  await settle();
}
const sectionSelect = (): HTMLSelectElement => screen.getByLabelText('Section') as HTMLSelectElement;
const textArea = (): HTMLTextAreaElement => screen.getByPlaceholderText('Plain text. 2000 characters at most.') as HTMLTextAreaElement;
const sendButton = (): HTMLButtonElement => screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement;
const type = (v: string): void => { fireEvent.change(textArea(), { target: { value: v } }); };

describe('the action asks who receives comments first', () => {
  it('asks on open, and is disabled and named while the destination is unanswered', async () => {
    let answer: (v: unknown) => void = () => {};
    dest.mockReturnValue(new Promise((r) => { answer = r; }));
    mount();
    expect(dest).toHaveBeenCalledWith('project-a', PIN);
    expect(list).toHaveBeenCalledWith('project-a', 'specs', 'a.md');
    const b = screen.getByRole('button', { name: 'Comment: Checking who receives comments…' }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    await act(async () => { answer(DEST); });
    expect((screen.getByRole('button', { name: 'Comment' }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('asks again on a later open, and not while closed', async () => {
    const view = mount(null, false);
    await settle();
    expect(dest).not.toHaveBeenCalled();
    view.rerender(<div><DocComments project="project-a" pin={PIN} source="# x" place={null} open /></div>);
    await settle();
    expect(dest).toHaveBeenCalledTimes(1);
    view.rerender(<div><DocComments project="project-a" pin={PIN} source="# x" place={null} open={false} /></div>);
    view.rerender(<div><DocComments project="project-a" pin={PIN} source="# x" place={null} open /></div>);
    await settle();
    expect(dest).toHaveBeenCalledTimes(2);
  });
  it('with no owner says why, disables the action and opens nothing', async () => {
    dest.mockResolvedValue({ ok: false, word: 'document-unowned' });
    mount();
    await settle();
    const b = screen.getByRole('button', { name: 'Comment' }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(screen.getByText('No programme owns this document.')).toBeTruthy();
    expect(b.getAttribute('aria-describedby')).toBeTruthy();
    fireEvent.click(b);
    await settle();
    expect(screen.queryByText('Comment on this section')).toBeNull();
    expect(headings).not.toHaveBeenCalled();
  });
  it('while sign-in is dark disables the action with "Comments need sign-in"', async () => {
    dest.mockResolvedValue({ ok: false, word: 'auth-off' });
    mount();
    await settle();
    expect((screen.getByRole('button', { name: 'Comment' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Comments need sign-in')).toBeTruthy();
  });
});

describe('the composer\'s section', () => {
  it('starts on the explicit place\'s heading', async () => {
    await openComposer('plan');
    expect(sectionSelect().value).toBe('5-5');
    type('a note');
    expect(sendButton().disabled).toBe(false);
  });
  it('starts on no section without a place, and Send stays off (never the first heading)', async () => {
    await openComposer(null);
    expect(sectionSelect().value).toBe('');
    expect(within(sectionSelect()).getAllByRole('option')[0]!.textContent).toBe('Choose a section');
    type('a note');
    expect(sendButton().disabled).toBe(true);
    fireEvent.change(sectionSelect(), { target: { value: '1-1' } });
    expect(sendButton().disabled).toBe(false);
  });
  it('starts on no section when the place names no heading', async () => {
    await openComposer('nowhere');
    expect(sectionSelect().value).toBe('');
  });
  describe('settles on the place the composer opened with (F3a)', () => {
    const PARTS = [H(1, 'Part 1', 'part-1'), H(5, 'Part 3', 'part-3')];
    const at = (place: string | null): ReactNode => (
      <div onKeyDown={parentKey}><DocComments project="project-a" pin={PIN} source={'# Part 1\n\n## Part 3\n'} place={place} open /></div>
    );
    async function openAt(place: string | null): Promise<ReturnType<typeof render>> {
      const view = render(at(place));
      await settle();
      fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
      await screen.findByText('Comment on this section');
      return view;
    }
    it('keeps the section and the text when the page\'s place changes under the open composer', async () => {
      headings.mockResolvedValue({ kind: 'headings', headings: PARTS } as never);
      const view = await openAt('part-3');
      await settle();
      expect(sectionSelect().value).toBe('5-5');
      type('typed words');
      view.rerender(at('part-1'));
      await settle();
      expect(sectionSelect().value).toBe('5-5');
      expect(within(sectionSelect()).getByRole('option', { name: 'Part 3', selected: true })).toBeTruthy();
      expect(textArea().value).toBe('typed words');
    });
    it('settles on the opened place\'s heading when the headings arrive, and a later place change does not move it', async () => {
      let ready: (v: unknown) => void = () => {};
      headings.mockReturnValue(new Promise((r) => { ready = r; }) as never);
      const view = await openAt('part-3');
      expect(sectionSelect().value).toBe('');
      view.rerender(at('part-1'));
      await act(async () => { ready({ kind: 'headings', headings: PARTS }); });
      await settle();
      expect(sectionSelect().value).toBe('5-5');
      view.rerender(at(null));
      await settle();
      expect(sectionSelect().value).toBe('5-5');
    });
    it('stays on "Choose a section" when the opened place names no heading, whatever the place becomes', async () => {
      headings.mockResolvedValue({ kind: 'headings', headings: PARTS } as never);
      const view = await openAt('nowhere');
      await settle();
      expect(sectionSelect().value).toBe('');
      view.rerender(at('part-1'));
      await settle();
      expect(sectionSelect().value).toBe('');
    });
  });
  it('shows "line N" for a repeated title', async () => {
    headings.mockResolvedValue({ kind: 'headings', headings: [H(1, 'Intro', null), H(9, 'Intro', null)] } as never);
    await openComposer(null);
    const texts = within(sectionSelect()).getAllByRole('option').map((o) => o.textContent);
    expect(texts).toEqual(['Choose a section', 'Intro (line 1)', 'Intro (line 9)']);
  });
  it('past the limit says how many are over and why Send is off (A2)', async () => {
    await openComposer('plan');
    type('x'.repeat(2005));
    expect(screen.getByText('5 over the limit of 2000 characters: shorten the comment to send it.')).toBeTruthy();
    expect(screen.queryByText(/ left$/)).toBeNull();
    expect(sendButton().disabled).toBe(true);
    type('x'.repeat(2000));
    expect(screen.getByText('0 left')).toBeTruthy();
    expect(sendButton().disabled).toBe(false);
  });
  it('says the sections could not be listed and keeps Send off when the job fails', async () => {
    headings.mockResolvedValue({ kind: 'not-rendered', why: 'failed' } as never);
    await openComposer('plan');
    expect(screen.getByText('The sections could not be listed.')).toBeTruthy();
    type('a note');
    expect(sendButton().disabled).toBe(true);
  });
  it('starts the headings job once, on the first open, with the source', async () => {
    await openComposer(null);
    expect(headings).toHaveBeenCalledTimes(1);
    expect(headings.mock.calls[0]![0]).toBe('# Intro\n\n## Plan\n');
    expect(headings.mock.calls[0]![1]).toMatchObject({ headings: true });
  });
  it('shows what the reader sees: the pin\'s short commit, the coordinator and the room left', async () => {
    await openComposer('plan');
    expect(screen.getByText('as read at a1b2c3d4')).toBeTruthy();
    expect(screen.getByText('coordinator of programme-a (session lane-a)')).toBeTruthy();
    expect(screen.getByText('2000 left')).toBeTruthy();
    type('abc');
    expect(screen.getByText('1997 left')).toBeTruthy();
  });
});

describe('a send, a refusal and a retry', () => {
  it('sends the raw text with the preview and the section\'s lines', async () => {
    await openComposer('plan');
    type('  a note  ');
    await act(async () => { fireEvent.click(sendButton()); });
    expect(send).toHaveBeenCalledTimes(1);
    const ask = send.mock.calls[0]![0] as Record<string, unknown>;
    expect(ask).toMatchObject({
      project: 'project-a', pin: PIN, section: { line: 5, lineEnd: 5, level: 2 },
      expect: { programme: 'programme-a', coordinator: 'lane-a' }, text: '  a note  ',
    });
    expect(String(ask.requestId)).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
  it('keeps the text in the box and in the tab\'s storage on a refusal, and clears the key on accept', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'version-moved' });
    await openComposer('plan');
    type('my words');
    await act(async () => { fireEvent.click(sendButton()); });
    expect(textArea().value).toBe('my words');
    const status = screen.getByRole('status');
    expect(status.textContent).toContain('The document changed since you opened it. Open it again to comment.');
    expect(status.textContent).toContain('Nothing was sent; your text is kept.');
    const key = draftKey('project-a', PIN);
    const saved = JSON.parse(window.sessionStorage.getItem(key) ?? 'null') as { attempt: { requestId: string }; text: string };
    expect(saved.text).toBe('my words');
    expect(saved.attempt.requestId).toBe((send.mock.calls[0]![0] as { requestId: string }).requestId);
    expect(window.sessionStorage.length).toBe(1);
    await act(async () => { fireEvent.click(sendButton()); });
    expect(window.sessionStorage.getItem(key)).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Queued: sent to lane-a.');
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
  });
  it('keeps the text when no answer came at all', async () => {
    send.mockResolvedValueOnce(UNREACHABLE);
    await openComposer('plan');
    type('my words');
    await act(async () => { fireEvent.click(sendButton()); });
    expect(textArea().value).toBe('my words');
    expect(window.sessionStorage.getItem(draftKey('project-a', PIN))).not.toBeNull();
  });
  it.each(['unreachable', 'unreadable'])('tells a %s send as unknown, never as "nothing was sent" (review of SC4.2, F1)', async (word) => {
    send.mockResolvedValueOnce({ ok: false, word });
    await openComposer('plan');
    type('my words');
    await act(async () => { fireEvent.click(sendButton()); });
    const said = screen.getByRole('status').textContent ?? '';
    expect(said).toContain('It is not known whether the comment was sent.');
    expect(said).toContain('Your text is kept, and sending it unchanged cannot make a second comment.');
    expect(said).not.toContain('Nothing was sent');
    expect(textArea().value).toBe('my words');
  });
  it('still tells a refusal the server answered as "nothing was sent" (review of SC4.2, F1)', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'too-many' });
    await openComposer('plan');
    type('my words');
    await act(async () => { fireEvent.click(sendButton()); });
    const said = screen.getByRole('status').textContent ?? '';
    expect(said).toContain('Nothing was sent; your text is kept.');
    expect(said).not.toContain('not known');
  });
  it('after an unknown outcome an unedited Send reuses the request id and says nothing of a second comment (F1)', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'unreadable' });
    await openComposer('plan');
    type('same words');
    await act(async () => { fireEvent.click(sendButton()); });
    expect(screen.queryByText(/may be a second comment/)).toBeNull();
    await act(async () => { fireEvent.click(sendButton()); });
    const ids = send.mock.calls.map((c: unknown[]) => (c[0] as { requestId: string }).requestId);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
    expect(screen.queryByText(/may be a second comment/)).toBeNull();
  });
  it('after an unknown outcome an edit says it may be a second comment before Send, and the send takes a new id (F1)', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'unreachable' });
    await openComposer('plan');
    type('same words');
    await act(async () => { fireEvent.click(sendButton()); });
    type('same words, edited');
    expect(screen.getByText('The earlier send may have arrived, so this may be a second comment.')).toBeTruthy();
    expect(send).toHaveBeenCalledTimes(1);
    type('same words');
    expect(screen.queryByText(/may be a second comment/)).toBeNull();
    type('same words, edited');
    await act(async () => { fireEvent.click(sendButton()); });
    const ids = send.mock.calls.map((c: unknown[]) => (c[0] as { requestId: string }).requestId);
    expect(ids[1]).not.toBe(ids[0]);
  });
  it('says nothing of a second comment after an edit that follows a refusal the server answered (F1)', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'unavailable' });
    await openComposer('plan');
    type('same words');
    await act(async () => { fireEvent.click(sendButton()); });
    type('same words, edited');
    expect(screen.queryByText(/may be a second comment/)).toBeNull();
  });
  it('keeps the warning after a later edited send the server refused (F1)', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'unreachable' }).mockResolvedValueOnce({ ok: false, word: 'too-many' });
    await openComposer('plan');
    type('same words');
    await act(async () => { fireEvent.click(sendButton()); });
    type('same words, edited');
    expect(screen.getByText(COMMENT_TEXT.maybeSecond)).toBeTruthy();
    await act(async () => { fireEvent.click(sendButton()); });
    expect(screen.getByRole('status').textContent ?? '').toContain('Nothing was sent');
    type('same words, edited again');
    expect(screen.getByText(COMMENT_TEXT.maybeSecond)).toBeTruthy();
  });
  it('keeps the warning when the composer is closed and opened again on the section (F2)', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'unreachable' });
    await openComposer('plan');
    type('same words');
    await act(async () => { fireEvent.click(sendButton()); });
    fireEvent.keyDown(textArea(), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('Comment on this section')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    await screen.findByText('Comment on this section');
    await settle();
    expect(textArea().value).toBe('same words');
    expect(screen.queryByText(COMMENT_TEXT.maybeSecond)).toBeNull();
    type('same words, edited');
    expect(screen.getByText(COMMENT_TEXT.maybeSecond)).toBeTruthy();
  });
  it('asks the destination again on owner-changed', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'owner-changed' });
    await openComposer('plan');
    expect(dest).toHaveBeenCalledTimes(1);
    type('my words');
    await act(async () => { fireEvent.click(sendButton()); });
    await settle();
    expect(dest).toHaveBeenCalledTimes(2);
    expect(textArea().value).toBe('my words');
  });
  it('reuses the request id on a retry of the same text and section, and mints a new one for an edit', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'unavailable' }).mockResolvedValueOnce({ ok: false, word: 'unavailable' });
    await openComposer('plan');
    type('same words');
    await act(async () => { fireEvent.click(sendButton()); });
    await act(async () => { fireEvent.click(sendButton()); });
    const ids = send.mock.calls.map((c: unknown[]) => (c[0] as { requestId: string }).requestId);
    expect(ids[1]).toBe(ids[0]);
    type('same words, edited');
    await act(async () => { fireEvent.click(sendButton()); });
    const third = (send.mock.calls[2]![0] as { requestId: string }).requestId;
    expect(third).not.toBe(ids[0]);
  });
  it('mints a new id after key-conflict, so a retry is not refused again (review of SC4.2, I1)', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'key-conflict' });
    await openComposer('plan');
    type('same words');
    await act(async () => { fireEvent.click(sendButton()); });
    expect(textArea().value).toBe('same words');
    await act(async () => { fireEvent.click(sendButton()); });
    const ids = send.mock.calls.map((c: unknown[]) => (c[0] as { requestId: string }).requestId);
    expect(ids).toHaveLength(2);
    expect(ids[1]).not.toBe(ids[0]);
  });
  it('keeps the pin the composer opened on, and its request id, when the pin moves under it (review of SC4.2, I1; F2)', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'unavailable' });
    const view = mount('plan');
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    await screen.findByText('Comment on this section');
    await settle();
    type('same words');
    await act(async () => { fireEvent.click(sendButton()); });
    const moved: DocPin = { ...PIN, commit: 'b'.repeat(40) } as DocPin;
    view.rerender(<div onKeyDown={parentKey}><DocComments project="project-a" pin={moved} source={'# Intro\n\n## Plan\n'} place="plan" open /></div>);
    await settle();
    await act(async () => { fireEvent.click(sendButton()); });
    const calls = send.mock.calls.map((c: unknown[]) => c[0] as { requestId: string; pin: DocPin });
    expect(calls).toHaveLength(2);
    expect(calls[1]!.pin).toEqual(PIN);
    expect(calls[1]!.requestId).toBe(calls[0]!.requestId);
  });
  it('offers Check again when the destination asked again fails, and Send comes back when it answers (SC5.0d)', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'owner-changed' });
    await openComposer('plan');
    dest.mockResolvedValueOnce(UNREACHABLE);
    type('my words');
    await act(async () => { fireEvent.click(sendButton()); });
    await settle();
    expect(sendButton().disabled).toBe(true);
    const again = within(screen.getByRole('dialog')).getByRole('button', { name: 'Check again' });
    dest.mockResolvedValueOnce(DEST);
    await act(async () => { fireEvent.click(again); });
    await settle();
    expect(sendButton().disabled).toBe(false);
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Check again' })).toBeNull();
    expect(textArea().value).toBe('my words');
  });
  it('shows no Check again while the destination is ready, or while it is being asked (SC5.0d)', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'owner-changed' });
    await openComposer('plan');
    expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull();
    dest.mockReturnValueOnce(new Promise(() => {}));
    type('my words');
    await act(async () => { fireEvent.click(sendButton()); });
    await settle();
    expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull();
  });
  it('does not ask again, nor turn Send off, for a pin that moved only in its commit (SC5.0d)', async () => {
    const view = mount('plan');
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    await screen.findByText('Comment on this section');
    await settle();
    type('my words');
    const asked = dest.mock.calls.length;
    const moved: DocPin = { ...PIN, commit: 'b'.repeat(40) } as DocPin;
    view.rerender(<div onKeyDown={parentKey}><DocComments project="project-a" pin={moved} source={'# Intro\n\n## Plan\n'} place="plan" open /></div>);
    await settle();
    expect(dest.mock.calls.length).toBe(asked);
    expect(sendButton().disabled).toBe(false);
  });
  it('keeps the composer asking while the destination of a moved pin is asked (SC5.0c)', async () => {
    const view = mount('plan');
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    await screen.findByText('Comment on this section');
    await settle();
    type('my words');
    expect(sendButton().disabled).toBe(false);
    dest.mockReturnValueOnce(new Promise(() => {}));
    const other: DocPin = { ...PIN, servedRef: 'refs/heads/other' } as DocPin;
    view.rerender(<div onKeyDown={parentKey}><DocComments project="project-a" pin={other} source={'# Intro\n\n## Plan\n'} place="plan" open /></div>);
    await settle();
    expect(sendButton().disabled).toBe(true);
    expect(within(screen.getByRole('dialog')).getByText('Checking who receives comments…')).toBeTruthy();
  });
  it('turns Send off with the reason when the destination asked again after owner-changed has none (review of SC4.2, M2)', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'owner-changed' });
    await openComposer('plan');
    dest.mockResolvedValue({ ok: false, word: 'document-unowned' });
    type('my words');
    await act(async () => { fireEvent.click(sendButton()); });
    await settle();
    expect(sendButton().disabled).toBe(true);
    expect(screen.getAllByText('No programme owns this document.').length).toBeGreaterThan(0);
    expect(textArea().value).toBe('my words');
  });
  describe('while the destination is asked again after owner-changed (A3)', () => {
    /** Opens, types, sends into an `owner-changed` refusal, and holds the re-ask: `answer` settles it. */
    async function heldReask(): Promise<(v: unknown) => void> {
      send.mockResolvedValueOnce({ ok: false, word: 'owner-changed' });
      await openComposer('plan');
      let answer: (v: unknown) => void = () => {};
      dest.mockReturnValueOnce(new Promise((r) => { answer = r; }));
      type('my words');
      await act(async () => { fireEvent.click(sendButton()); });
      await settle();
      return answer;
    }
    it('turns Send off and says it is asking, in place of the old recipient', async () => {
      await heldReask();
      expect(sendButton().disabled).toBe(true);
      expect(within(screen.getByRole('dialog')).getByText('Checking who receives comments…')).toBeTruthy();
      expect(screen.queryByText('coordinator of programme-a (session lane-a)')).toBeNull();
      expect(textArea().value).toBe('my words');
    });
    it('shows no recipient beside the reason when the answer is off', async () => {
      const answer = await heldReask();
      await act(async () => { answer({ ok: false, word: 'document-unowned' }); });
      await settle();
      expect(sendButton().disabled).toBe(true);
      expect(screen.queryByText(/coordinator of/)).toBeNull();
      expect(screen.queryByText('To')).toBeNull();
      expect(within(screen.getByRole('dialog')).getByText('No programme owns this document.')).toBeTruthy();
    });
    it('shows the new recipient and lets Send follow the text rule when it is ready again', async () => {
      const answer = await heldReask();
      await act(async () => { answer({ ok: true, value: { programme: 'programme-a', coordinator: 'lane-b' } }); });
      await settle();
      expect(screen.getByText('coordinator of programme-a (session lane-b)')).toBeTruthy();
      expect(screen.getByText('To')).toBeTruthy();
      expect(sendButton().disabled).toBe(false);
      await act(async () => { fireEvent.click(sendButton()); });
      expect((send.mock.calls[1]![0] as { expect: unknown }).expect).toEqual({ programme: 'programme-a', coordinator: 'lane-b' });
    });
  });
  it('mints a new id when the section changes', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'unavailable' });
    await openComposer('plan');
    type('same words');
    await act(async () => { fireEvent.click(sendButton()); });
    fireEvent.change(sectionSelect(), { target: { value: '1-1' } });
    await act(async () => { fireEvent.click(sendButton()); });
    const ids = send.mock.calls.map((c: unknown[]) => (c[0] as { requestId: string }).requestId);
    expect(ids[1]).not.toBe(ids[0]);
  });
  it('restores a saved draft, its text and its request id, on open', async () => {
    const id = 'AAAAAAAAAAAAAAAAAAAAAA';
    const lines = { line: 5, lineEnd: 5 };
    window.sessionStorage.setItem(draftKey('project-a', PIN), JSON.stringify({ text: 'kept from before', lines, attempt: { requestId: id, text: 'kept from before', lines }, unknown: [], version: draftVersion(PIN), path: ['Intro'], twin: false }));
    await openComposer('plan');
    expect(textArea().value).toBe('kept from before');
    await act(async () => { fireEvent.click(sendButton()); });
    expect((send.mock.calls[0]![0] as { requestId: string }).requestId).toBe(id);
  });
  describe('the text is kept while it is typed (SC5.4)', () => {
    const reopen = async (): Promise<void> => {
      fireEvent.keyDown(textArea(), { key: 'Escape' });
      await waitFor(() => expect(screen.queryByText('Comment on this section')).toBeNull());
      fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
      await screen.findByText('Comment on this section');
      await settle();
    };
    it('keeps text typed with no section, and Send stays off until one is picked (a)', async () => {
      await openComposer();
      type('words with no section');
      await reopen();
      expect(textArea().value).toBe('words with no section');
      expect(sectionSelect().value).toBe('');
      expect(sendButton().disabled).toBe(true);
      fireEvent.change(sectionSelect(), { target: { value: '5-5' } });
      expect(sendButton().disabled).toBe(false);
    });
    it('keeps the text and the section across a close and reopen (b)', async () => {
      await openComposer('plan');
      fireEvent.change(sectionSelect(), { target: { value: '1-1' } });
      type('on the intro');
      await reopen();
      expect(textArea().value).toBe('on the intro');
      expect(sectionSelect().value).toBe('1-1');
    });
    describe('on another version of the document, the text comes back only where its section is unchanged (c, D-9281)', () => {
      // Lines: 1 "# Intro", 3 "intro words", 5 "## Plan", 7 "plan words", 9 "## Later", 11 "later words".
      const SRC = '# Intro\n\nintro words\n\n## Plan\n\nplan words\n\n## Later\n\nlater words\n';
      const MOVED: DocPin = { ...PIN, commit: 'b'.repeat(40) } as DocPin;
      /** The headings of `src` as the job lists them: every `#` line, its label, its level, and the label in lower case as its id. */
      const headingsOf = (src: string): RenderedHeading[] => src.split('\n').flatMap((l, i) => {
        const m = /^(#{1,6}) (.*)$/.exec(l);
        return m === null ? [] : [{ id: m[2]!.toLowerCase(), level: m[1]!.length, line: i + 1, lineEnd: i + 1, label: m[2]! }];
      });
      const at = (pin: DocPin, source: string): ReactNode => (
        <div onKeyDown={parentKey}><DocComments project="project-a" pin={pin} source={source} place="plan" open /></div>
      );
      const openNow = async (): Promise<void> => {
        fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
        await screen.findByText('Comment on this section');
        await settle();
      };
      const close = async (): Promise<void> => {
        fireEvent.keyDown(textArea(), { key: 'Escape' });
        await waitFor(() => expect(screen.queryByText('Comment on this section')).toBeNull());
      };
      /** Types `words` on the Plan section of the first version, then closes the composer. */
      async function typedOnFirst(words = 'my words'): Promise<ReturnType<typeof render>> {
        headings.mockImplementation(async (src: string) => ({ kind: 'headings', headings: headingsOf(src) }) as never);
        const view = render(at(PIN, SRC));
        await settle();
        await openNow();
        expect(sectionSelect().value).toBe('5-5');
        type(words);
        await close();
        return view;
      }
      async function openOn(view: ReturnType<typeof render>, pin: DocPin, source: string): Promise<void> {
        view.rerender(at(pin, source));
        await settle();
        await openNow();
      }

      it('the same bytes: a change elsewhere in the file keeps the text and the section', async () => {
        const view = await typedOnFirst();
        await openOn(view, MOVED, SRC.replace('later words', 'later words, edited'));
        expect(textArea().value).toBe('my words');
        expect(sectionSelect().value).toBe('5-5');
        expect(textArea().disabled).toBe(false);
        expect(screen.queryByText(COMMENT_TEXT.maybeSecond)).toBeNull();
      });
      it('other bytes: a change inside the section opens empty, and no warning', async () => {
        const view = await typedOnFirst();
        await openOn(view, MOVED, SRC.replace('plan words', 'plan words, edited'));
        expect(textArea().value).toBe('');
        expect(screen.queryByText(COMMENT_TEXT.maybeSecond)).toBeNull();
        expect(window.sessionStorage.getItem(draftKey('project-a', PIN)), 'nothing stands, so the key is gone').toBeNull();
      });
      it("shifted lines: the section's text comes back at its new lines, and a send names them", async () => {
        const view = await typedOnFirst();
        await openOn(view, MOVED, SRC.replace('intro words', 'intro words\nand one line more'));
        expect(textArea().value).toBe('my words');
        expect(sectionSelect().value).toBe('6-6');
        await act(async () => { fireEvent.click(sendButton()); });
        const call = send.mock.calls.at(-1)![0] as { pin: DocPin; section: { line: number } };
        expect(call.pin).toEqual(MOVED);
        expect(call.section.line).toBe(6);
      });
      it("while this version's headings are on their way: the box is empty and off, Send is off, and the kept draft is not written over", async () => {
        const view = await typedOnFirst();
        const kept = window.sessionStorage.getItem(draftKey('project-a', PIN));
        expect(kept).toContain('my words');
        let answer: (v: unknown) => void = () => {};
        headings.mockImplementationOnce(() => new Promise((r) => { answer = r; }) as never);
        const source = SRC.replace('later words', 'later words, edited');
        await openOn(view, MOVED, source);
        expect(textArea().value).toBe('');
        expect(textArea().disabled).toBe(true);
        expect(sendButton().disabled).toBe(true);
        expect(window.sessionStorage.getItem(draftKey('project-a', PIN))).toBe(kept);
        await act(async () => { answer({ kind: 'headings', headings: headingsOf(source) }); });
        await settle();
        expect(textArea().value).toBe('my words');
        expect(textArea().disabled).toBe(false);
        expect(window.sessionStorage.getItem(draftKey('project-a', PIN))).toContain(draftVersion(MOVED).split('\u0000')[1]!);
      });
      it('an unknown send of the first version warns on the next, and the send there takes a new id: the old id never goes with the new commit', async () => {
        headings.mockImplementation(async (src: string) => ({ kind: 'headings', headings: headingsOf(src) }) as never);
        send.mockResolvedValueOnce({ ok: false, word: 'unreachable' });
        const view = render(at(PIN, SRC));
        await settle();
        await openNow();
        type('my words');
        await act(async () => { fireEvent.click(sendButton()); });
        await close();
        await openOn(view, MOVED, SRC);
        expect(textArea().value).toBe('my words');
        expect(screen.getByText(COMMENT_TEXT.maybeSecond)).toBeTruthy();
        await act(async () => { fireEvent.click(sendButton()); });
        const calls = send.mock.calls.map((c: unknown[]) => c[0] as { requestId: string; pin: DocPin });
        expect(calls).toHaveLength(2);
        expect(calls[0]!.pin).toEqual(PIN);
        expect(calls[1]!.pin).toEqual(MOVED);
        expect(calls[1]!.requestId).not.toBe(calls[0]!.requestId);
      });
      // Review 4775 F3: a failed headings job decided nothing, so the stored draft is neither read, removed nor written over; the
      // composer goes on waiting (the box empty and off, the sections not listed); the job runs again at the next opening, and a
      // success there decides.
      it("when this version's headings fail, nothing is decided: the stored draft survives, and comes back after a later success", async () => {
        headings.mockImplementation(async (src: string) => ({ kind: 'headings', headings: headingsOf(src) }) as never);
        send.mockResolvedValueOnce({ ok: false, word: 'unreachable' });
        const view = render(at(PIN, SRC));
        await settle();
        await openNow();
        type('my words');
        await act(async () => { fireEvent.click(sendButton()); });
        await close();
        const kept = window.sessionStorage.getItem(draftKey('project-a', PIN));
        expect(kept).toContain('my words');
        headings.mockRejectedValueOnce(new Error('job failed'));
        // Another source, so the job runs again (over the same text it is not run twice).
        const source = SRC.replace('later words', 'later words, edited');
        await openOn(view, MOVED, source);
        expect(screen.getByText(COMMENT_TEXT.noSections)).toBeTruthy();
        expect(textArea().value).toBe('');
        expect(textArea().disabled, 'the box stays off while nothing is decided').toBe(true);
        expect(sendButton().disabled).toBe(true);
        expect(window.sessionStorage.getItem(draftKey('project-a', PIN)), 'the stored draft is left as it was').toBe(kept);
        await close();
        expect(window.sessionStorage.getItem(draftKey('project-a', PIN))).toBe(kept);
        // The next opening runs the job again; it succeeds, and decides.
        await openNow();
        expect(textArea().value).toBe('my words');
        expect(sectionSelect().value).toBe('5-5');
        expect(screen.getByText(COMMENT_TEXT.maybeSecond)).toBeTruthy();
      });
      // Review 4775 F2: two sections with the same own bytes and the same heading path, neither at the old lines. The text comes back
      // on the nearest, and the composer asks the person to check the section instead of saying it is the one chosen then.
      it('more than one section reads the same: the text comes back on the nearest, with a note asking to check the section', async () => {
        const twin = '# Intro\n\n## Plan\n\n### Risks\n\nNone.\n\n### Risks\n\nNone.\n';
        headings.mockImplementation(async (src: string) => ({ kind: 'headings', headings: headingsOf(src) }) as never);
        const view = render(<div onKeyDown={parentKey}><DocComments project="project-a" pin={PIN} source={twin} place={null} open /></div>);
        await settle();
        await openNow();
        fireEvent.change(sectionSelect(), { target: { value: '9-9' } });
        type('my words');
        await close();
        view.rerender(<div onKeyDown={parentKey}><DocComments project="project-a" pin={MOVED} source={`one line more\n${twin}`} place={null} open /></div>);
        await settle();
        await openNow();
        expect(textArea().value).toBe('my words');
        expect(sectionSelect().value).toBe('10-10');
        expect(screen.getByText(COMMENT_TEXT.draftTwin)).toBeTruthy();
        expect(screen.queryByText(COMMENT_TEXT.draftSection), 'never the "chosen then" note').toBeNull();
        // Review 4798 F2: the mark is kept with the stored draft until the person picks a section, so a close and a reopen on this
        // version, the select untouched, still asks them to check, and never says "chosen then".
        await close();
        await openNow();
        expect(textArea().value).toBe('my words');
        expect(sectionSelect().value).toBe('10-10');
        expect(screen.getByText(COMMENT_TEXT.draftTwin), 'reopened, the select untouched: still the check note').toBeTruthy();
        expect(screen.queryByText(COMMENT_TEXT.draftSection), 'reopened: never the "chosen then" note').toBeNull();
        // Picking a section clears the mark: the note leaves, and the next reopen reads no mark.
        fireEvent.change(sectionSelect(), { target: { value: '6-6' } });
        expect(screen.queryByText(COMMENT_TEXT.draftTwin)).toBeNull();
        // Picked back: the section is the person's own choice now, so the check note does not return.
        fireEvent.change(sectionSelect(), { target: { value: '10-10' } });
        expect(screen.queryByText(COMMENT_TEXT.draftTwin), 'picked back: the mark is gone').toBeNull();
        fireEvent.change(sectionSelect(), { target: { value: '6-6' } });
        await close();
        await openNow();
        expect(sectionSelect().value).toBe('6-6');
        expect(screen.queryByText(COMMENT_TEXT.draftTwin), 'picked: no mark is kept').toBeNull();
      });
      // Review 5530 F1: the mark stays across a third commit that left one match (the twin's own words edited), so the note it
      // draws must be true of that state too: it says the section was a guess among sections that read the same, never that more
      // than one section of this version does.
      it('v1, v2, v3: the check note kept after one match is left says what is still true', async () => {
        const twin = '# Intro\n\n## Plan\n\n### Risks\n\nNone.\n\n### Risks\n\nNone.\n';
        const v2 = `one line more\n${twin}`;
        const v3 = v2.replace('None.', 'Some, now.');
        const THIRD: DocPin = { ...PIN, commit: 'c'.repeat(40) } as DocPin;
        headings.mockImplementation(async (src: string) => ({ kind: 'headings', headings: headingsOf(src) }) as never);
        const view = render(<div onKeyDown={parentKey}><DocComments project="project-a" pin={PIN} source={twin} place={null} open /></div>);
        await settle();
        await openNow();
        fireEvent.change(sectionSelect(), { target: { value: '9-9' } });
        type('my words');
        await close();
        view.rerender(<div onKeyDown={parentKey}><DocComments project="project-a" pin={MOVED} source={v2} place={null} open /></div>);
        await settle();
        await openNow();
        expect(sectionSelect().value).toBe('10-10');
        expect(screen.getByText(COMMENT_TEXT.draftTwin), 'v2: two sections read the same').toBeTruthy();
        await close();
        view.rerender(<div onKeyDown={parentKey}><DocComments project="project-a" pin={THIRD} source={v3} place={null} open /></div>);
        await settle();
        await openNow();
        expect(textArea().value).toBe('my words');
        expect(sectionSelect().value, 'v3: one match is left, at the same lines').toBe('10-10');
        const note = screen.getByText(COMMENT_TEXT.draftTwin);
        expect(note.textContent).toBe(
          'Kept from before: this section was a guess, because more than one section read the same as the one chosen then. '
          + 'Check that this is the section you mean.');
        expect(note.textContent, 'never a claim about this version').not.toContain('of this version reads the same');
      });
      // Review 4822 F5: once a send was accepted the select is disabled, and neither note stands over it.
      it('after a send was accepted, neither the check note nor the chosen-then note is shown', async () => {
        const twin = '# Intro\n\n## Plan\n\n### Risks\n\nNone.\n\n### Risks\n\nNone.\n';
        headings.mockImplementation(async (src: string) => ({ kind: 'headings', headings: headingsOf(src) }) as never);
        const view = render(<div onKeyDown={parentKey}><DocComments project="project-a" pin={PIN} source={twin} place={null} open /></div>);
        await settle();
        await openNow();
        fireEvent.change(sectionSelect(), { target: { value: '9-9' } });
        type('my words');
        await close();
        view.rerender(<div onKeyDown={parentKey}><DocComments project="project-a" pin={MOVED} source={`one line more\n${twin}`} place={null} open /></div>);
        await settle();
        await openNow();
        expect(screen.getByText(COMMENT_TEXT.draftTwin), 'the note stands before the send').toBeTruthy();
        await act(async () => { fireEvent.click(sendButton()); });
        expect(send).toHaveBeenCalledTimes(1);
        expect(sectionSelect().disabled, 'the select is off after the send').toBe(true);
        expect(screen.queryByText(COMMENT_TEXT.draftTwin), 'no check note after the send').toBeNull();
        expect(screen.queryByText(COMMENT_TEXT.draftSection), 'no chosen-then note after the send').toBeNull();
      });
      it('the same bytes under another heading are another section: a changed original opens empty (review 4775 F2, sequence A)', async () => {
        const parts = '# Doc\n\n## Part A\n\n### Risks\n\nNone.\n\n## Part B\n\n### Risks\n\nNone.\n';
        headings.mockImplementation(async (src: string) => ({ kind: 'headings', headings: headingsOf(src) }) as never);
        const view = render(<div onKeyDown={parentKey}><DocComments project="project-a" pin={PIN} source={parts} place={null} open /></div>);
        await settle();
        await openNow();
        fireEvent.change(sectionSelect(), { target: { value: '5-5' } });
        type('my words');
        await close();
        view.rerender(<div onKeyDown={parentKey}><DocComments project="project-a" pin={MOVED} source={parts.replace('None.', 'Some, now.')} place={null} open /></div>);
        await settle();
        await openNow();
        expect(textArea().value).toBe('');
        expect(sectionSelect().value).toBe('');
      });
      it('back on the first version, the draft written on the second comes back the same way', async () => {
        const view = await typedOnFirst();
        await openOn(view, MOVED, SRC);
        type('my words, on the second');
        await close();
        await openOn(view, PIN, SRC);
        expect(textArea().value).toBe('my words, on the second');
      });
    });
    it('opens empty after an accepted send, and the key is gone (d)', async () => {
      await openComposer('plan');
      type('sent words');
      await act(async () => { fireEvent.click(sendButton()); });
      expect(window.sessionStorage.getItem(draftKey('project-a', PIN))).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      await waitFor(() => expect(screen.queryByText('Comment on this section')).toBeNull());
      fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
      await screen.findByText('Comment on this section');
      await settle();
      expect(textArea().value).toBe('');
      expect(window.sessionStorage.getItem(draftKey('project-a', PIN))).toBeNull();
    });
    it('reuses the request id after an unknown outcome, a close and a reopen (e)', async () => {
      send.mockResolvedValueOnce({ ok: false, word: 'unreachable' });
      await openComposer('plan');
      type('same words');
      await act(async () => { fireEvent.click(sendButton()); });
      await reopen();
      await act(async () => { fireEvent.click(sendButton()); });
      const ids = send.mock.calls.map((c: unknown[]) => (c[0] as { requestId: string }).requestId);
      expect(ids).toHaveLength(2);
      expect(ids[1]).toBe(ids[0]);
    });
    it('removes the key when the text is emptied with no send behind it (f)', async () => {
      await openComposer('plan');
      type('a few words');
      expect(window.sessionStorage.getItem(draftKey('project-a', PIN))).not.toBeNull();
      type('');
      expect(window.sessionStorage.getItem(draftKey('project-a', PIN))).toBeNull();
    });
    it('lets the restored section win over the page\'s place, says so, and goes where the reader then chooses (g)', async () => {
      const lines = { line: 5, lineEnd: 5 };
      window.sessionStorage.setItem(draftKey('project-a', PIN), JSON.stringify({ text: 'kept words', lines, attempt: null, unknown: [], version: draftVersion(PIN), path: ['Intro'], twin: false }));
      await openComposer('intro');
      expect(sectionSelect().value).toBe('5-5');
      expect(textArea().value).toBe('kept words');
      expect(screen.getByText(COMMENT_TEXT.draftSection)).toBeTruthy();
      fireEvent.change(sectionSelect(), { target: { value: '1-1' } });
      expect(screen.queryByText(COMMENT_TEXT.draftSection)).toBeNull();
      expect(textArea().value).toBe('kept words');
      await act(async () => { fireEvent.click(sendButton()); });
      expect((send.mock.calls[0]![0] as { section: { line: number } }).section.line).toBe(1);
    });
    it('does not say it when the restored section is the page\'s place', async () => {
      const lines = { line: 5, lineEnd: 5 };
      window.sessionStorage.setItem(draftKey('project-a', PIN), JSON.stringify({ text: 'kept words', lines, attempt: null, unknown: [], version: draftVersion(PIN), path: ['Intro'], twin: false }));
      await openComposer('plan');
      expect(screen.queryByText(COMMENT_TEXT.draftSection)).toBeNull();
    });
    it('types and sends with a store that throws on every call (h)', async () => {
      const boom = (): never => { throw new Error('denied'); };
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom);
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom);
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(boom);
      await openComposer('plan');
      type('words in a broken store');
      await act(async () => { fireEvent.click(sendButton()); });
      expect(send).toHaveBeenCalledTimes(1);
      expect((send.mock.calls[0]![0] as { text: string }).text).toBe('words in a broken store');
      expect(screen.getByRole('status').textContent).toContain('Queued: sent to lane-a.');
    });
    it('says the text cannot be kept when the tab\'s store refuses a write, and says nothing while it keeps it (review 4679 M3)', async () => {
      await openComposer('plan');
      type('kept words');
      expect(screen.queryByText(COMMENT_TEXT.unkept)).toBeNull();
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
      type('words the store refuses');
      expect(screen.getByText(COMMENT_TEXT.unkept)).toBeTruthy();
    });
    it('stops saying the text cannot be kept once a later write succeeds (review 4775 F10)', async () => {
      await openComposer('plan');
      const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
      type('words the store refuses');
      expect(screen.getByText(COMMENT_TEXT.unkept)).toBeTruthy();
      refuse.mockRestore();
      type('words the store keeps');
      expect(JSON.parse(window.sessionStorage.getItem(draftKey('project-a', PIN)) ?? 'null')).toMatchObject({ text: 'words the store keeps' });
      expect(screen.queryByText(COMMENT_TEXT.unkept)).toBeNull();
    });
    it('keeps one draft per project: an equal pin in another project opens empty (review 4679 M4)', async () => {
      await openComposer('plan');
      type('words in project a');
      cleanup();
      render(<div><DocComments project="project-b" pin={PIN} source={'# Intro\n\n## Plan\n'} place="plan" open /></div>);
      await settle();
      fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
      await screen.findByText('Comment on this section');
      await settle();
      expect(textArea().value).toBe('');
      expect(window.sessionStorage.getItem(draftKey('project-a', PIN))).not.toBeNull();
    });
  });
  describe('a send still out when the composer closes or the page reloads (review of SC5, F1 with A2)', () => {
    type Answer = { ok: true; value: DocCommentReceipt } | { ok: false; word: string };
    /** Makes the next send wait for the answer this hands back. */
    const hold = (): { answer: (a: Answer) => Promise<void> } => {
      let resolve: (a: Answer) => void = () => {};
      send.mockImplementationOnce(() => new Promise<Answer>((r) => { resolve = r; }));
      return { answer: async (a) => { await act(async () => { resolve(a); await new Promise((r) => setTimeout(r, 0)); }); } };
    };
    const close = async (): Promise<void> => {
      fireEvent.keyDown(textArea(), { key: 'Escape' });
      await waitFor(() => expect(screen.queryByText('Comment on this section')).toBeNull());
    };
    const reopen = async (): Promise<void> => {
      await close();
      fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
      await screen.findByText('Comment on this section');
      await settle();
    };
    const stored = (): { text: string; attempt: { requestId: string; text: string } | null; unknown: { text: string; key: string; requestId?: string }[] } =>
      JSON.parse(window.sessionStorage.getItem(draftKey('project-a', PIN)) ?? 'null') as never;
    const ids = (): string[] => send.mock.calls.map((c: unknown[]) => (c[0] as { requestId: string }).requestId);

    it('after a close mid-send, an unedited Send reuses the id and says nothing of a second comment (i)', async () => {
      hold();
      await openComposer('plan');
      type('same words');
      await act(async () => { fireEvent.click(sendButton()); });
      await reopen();
      expect(textArea().value).toBe('same words');
      expect(screen.queryByText(COMMENT_TEXT.maybeSecond)).toBeNull();
      expect(sendButton().disabled).toBe(false);
      await act(async () => { fireEvent.click(sendButton()); });
      expect(ids()).toHaveLength(2);
      expect(ids()[1]).toBe(ids()[0]);
    });
    it('after a close mid-send, an edited text says it may be a second comment (ii)', async () => {
      hold();
      await openComposer('plan');
      type('same words');
      await act(async () => { fireEvent.click(sendButton()); });
      await reopen();
      expect(screen.queryByText(COMMENT_TEXT.maybeSecond)).toBeNull();
      type('same words, edited');
      expect(screen.getByText(COMMENT_TEXT.maybeSecond)).toBeTruthy();
    });
    it('after a reload mid-send, the stored draft holds the attempt and the unknown send, and a fresh page reuses the id (iii)', async () => {
      hold();
      await openComposer('plan');
      type('same words');
      await act(async () => { fireEvent.click(sendButton()); });
      cleanup();
      const s = stored();
      expect(s.attempt?.requestId).toBe(ids()[0]);
      expect(s.attempt?.text).toBe('same words');
      expect(s.unknown).toEqual([{ text: 'same words', key: '5-5', requestId: ids()[0] }]);
      await openComposer('plan');
      expect(screen.queryByText(COMMENT_TEXT.maybeSecond)).toBeNull();
      await act(async () => { fireEvent.click(sendButton()); });
      expect(ids()[1]).toBe(ids()[0]);
    });
    it('a refusal that arrives after an edit saves the words as they are now (iv)', async () => {
      const held = hold();
      await openComposer('plan');
      type('first words');
      await act(async () => { fireEvent.click(sendButton()); });
      type('edited words');
      await held.answer({ ok: false, word: 'version-moved' });
      expect(textArea().value).toBe('edited words');
      const s = stored();
      expect(s.text).toBe('edited words');
      expect(s.attempt?.requestId).toBe(ids()[0]);
      expect(s.attempt?.text).toBe('first words');
      expect(s.unknown).toEqual([]);
    });
    it('a late acceptance after a close never removes the words a newer composer has typed (v)', async () => {
      const held = hold();
      await openComposer('plan');
      type('old words');
      await act(async () => { fireEvent.click(sendButton()); });
      await reopen();
      type('newer words');
      await held.answer({ ok: true, value: RECEIPT });
      expect(stored().text).toBe('newer words');
      expect(textArea().value).toBe('newer words');
    });
    it('a late refusal after a close never overwrites the words a newer composer has typed (v)', async () => {
      const held = hold();
      await openComposer('plan');
      type('old words');
      await act(async () => { fireEvent.click(sendButton()); });
      await reopen();
      type('newer words');
      await held.answer({ ok: false, word: 'version-moved' });
      expect(stored().text).toBe('newer words');
      expect(textArea().value).toBe('newer words');
    });
    it('the draft already holds the attempt and the send when the request leaves (vi)', async () => {
      let seen: string | null = 'unset';
      send.mockImplementationOnce(() => { seen = window.sessionStorage.getItem(draftKey('project-a', PIN)); return Promise.resolve({ ok: true, value: RECEIPT }); });
      await openComposer('plan');
      type('same words');
      await act(async () => { fireEvent.click(sendButton()); });
      const s = JSON.parse(seen ?? 'null') as { attempt: { requestId: string } | null; unknown: unknown[] } | null;
      expect(s?.attempt?.requestId).toBe(ids()[0]);
      expect(s?.unknown).toEqual([{ text: 'same words', key: '5-5', requestId: ids()[0] }]);
    });
    it('a late refusal after words typed during the send and a close keeps those words, and keeps the refused send in the record', async () => {
      // A closed composer's answer never removes an entry (review 4679 F1): another opening may have sent the same id meanwhile.
      const held = hold();
      await openComposer('plan');
      type('first words');
      await act(async () => { fireEvent.click(sendButton()); });
      type('words typed while it was out');
      await close();
      await held.answer({ ok: false, word: 'version-moved' });
      const s = stored();
      expect(s.text).toBe('words typed while it was out');
      expect(s.attempt?.text).toBe('first words');
      expect(s.unknown).toEqual([{ text: 'first words', key: '5-5', requestId: ids()[0] }]);
    });
    it('a closed composer\'s late refusal never removes the record of the same send made again by a later opening (review 4679 F1)', async () => {
      // Opening 1 sends W and closes with the request out; opening 2 sends W unchanged (the same id, so the stored draft does not
      // change) and closes before its answer; then opening 1's request is refused by the server. That refusal says nothing of
      // opening 2's request, which may have been stored: an edit afterwards still says it may be a second comment.
      const first = hold();
      await openComposer('plan');
      type('same words');
      await act(async () => { fireEvent.click(sendButton()); });
      await reopen();
      hold();
      await act(async () => { fireEvent.click(sendButton()); });
      expect(ids()).toHaveLength(2);
      expect(ids()[1]).toBe(ids()[0]);
      await close();
      await first.answer({ ok: false, word: 'unavailable' });
      expect(stored().unknown).toEqual([{ text: 'same words', key: '5-5', requestId: ids()[0] }]);
      fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
      await screen.findByText('Comment on this section');
      await settle();
      type('same words, edited');
      expect(screen.getByText(COMMENT_TEXT.maybeSecond)).toBeTruthy();
    });
    it('a late acceptance after a close, with nothing newer written, clears the draft', async () => {
      const held = hold();
      await openComposer('plan');
      type('old words');
      await act(async () => { fireEvent.click(sendButton()); });
      await close();
      await held.answer({ ok: true, value: RECEIPT });
      expect(window.sessionStorage.getItem(draftKey('project-a', PIN))).toBeNull();
    });
  });
  describe('an unknown send keeps its own request id through other sends (review of SC5, fix round 1)', () => {
    const idsSent = (): string[] => send.mock.calls.map((c: unknown[]) => (c[0] as { requestId: string }).requestId);
    const click = async (): Promise<void> => { await act(async () => { fireEvent.click(sendButton()); }); await settle(); };
    const storedUnknown = (): { text: string; key: string; requestId?: string }[] =>
      (JSON.parse(window.sessionStorage.getItem(draftKey('project-a', PIN)) ?? 'null') as { unknown: { text: string; key: string; requestId?: string }[] }).unknown;

    it('words sent unknown, then other words refused, then the first words again reuse the first id (1)', async () => {
      send.mockResolvedValueOnce({ ok: false, word: 'unreachable' }).mockResolvedValueOnce({ ok: false, word: 'owner-changed' });
      await openComposer('plan');
      type('first words');
      await click();
      type('second words');
      await click();
      type('first words');
      await click();
      const ids = idsSent();
      expect(ids).toHaveLength(3);
      expect(ids[1]).not.toBe(ids[0]);
      expect(ids[2]).toBe(ids[0]);
    });
    it('the stored record carries each unknown send\'s id, and a reload reuses it (1)', async () => {
      send.mockResolvedValueOnce({ ok: false, word: 'unreachable' }).mockResolvedValueOnce({ ok: false, word: 'version-moved' });
      await openComposer('plan');
      type('first words');
      await click();
      type('second words');
      await click();
      expect(storedUnknown()).toEqual([{ text: 'first words', key: '5-5', requestId: idsSent()[0] }]);
      cleanup();
      await openComposer('plan');
      type('first words');
      await click();
      expect(idsSent()[2]).toBe(idsSent()[0]);
    });
    it('words that match no record take a new id, and the warning shows before they are sent (2)', async () => {
      send.mockResolvedValueOnce({ ok: false, word: 'unreachable' }).mockResolvedValueOnce({ ok: false, word: 'owner-changed' });
      await openComposer('plan');
      type('first words');
      await click();
      type('second words');
      await click();
      type('third words');
      expect(screen.getByText(COMMENT_TEXT.maybeSecond)).toBeTruthy();
      await click();
      const ids = idsSent();
      expect(ids).toHaveLength(3);
      expect(ids[2]).not.toBe(ids[0]);
      expect(ids[2]).not.toBe(ids[1]);
    });
    it('the same words on another section take a new id (1)', async () => {
      send.mockResolvedValueOnce({ ok: false, word: 'unreachable' });
      await openComposer('plan');
      type('first words');
      await click();
      fireEvent.change(sectionSelect(), { target: { value: '1-1' } });
      await click();
      const ids = idsSent();
      expect(ids[1]).not.toBe(ids[0]);
    });
    it('an id the server answered key-conflict for is spent: no record keeps it, and the same words never reuse it (3)', async () => {
      send.mockResolvedValueOnce({ ok: false, word: 'unreachable' })
        .mockResolvedValueOnce({ ok: false, word: 'key-conflict' })
        .mockResolvedValueOnce({ ok: false, word: 'version-moved' });
      await openComposer('plan');
      type('first words');
      await click();
      await click();
      const spent = idsSent()[0]!;
      expect(idsSent()[1]).toBe(spent);
      expect(storedUnknown().map((u) => u.requestId)).not.toContain(spent);
      type('second words');
      await click();
      type('first words');
      await click();
      const ids = idsSent();
      expect(ids).toHaveLength(4);
      expect(ids[2]).not.toBe(spent);
      expect(ids[3]).not.toBe(spent);
      expect(ids[3]).not.toBe(ids[2]);
    });
    it('the record carries the newest id of the same words: after a key-conflict, their next unknown send\'s id is the one reused (review 4679 M8)', async () => {
      // W unknown (id 0), W refused key-conflict (id 0 spent; the entry keeps no id), W unknown again under a fresh id (id 2),
      // other words refused, then W once more: the record's entry for W now carries id 2, and that is the id sent.
      send.mockResolvedValueOnce({ ok: false, word: 'unreachable' })
        .mockResolvedValueOnce({ ok: false, word: 'key-conflict' })
        .mockResolvedValueOnce({ ok: false, word: 'unreachable' })
        .mockResolvedValueOnce({ ok: false, word: 'version-moved' });
      await openComposer('plan');
      type('first words');
      await click();
      await click();
      await click();
      expect(storedUnknown()).toEqual([{ text: 'first words', key: '5-5', requestId: idsSent()[2] }]);
      type('other words');
      await click();
      type('first words');
      await click();
      const ids = idsSent();
      expect(ids).toHaveLength(5);
      expect(ids[2]).not.toBe(ids[0]);
      expect(ids[4]).toBe(ids[2]);
    });
    it('a key-conflict on a send leaves the next send of the same words with a fresh id (3)', async () => {
      send.mockResolvedValueOnce({ ok: false, word: 'unreachable' }).mockResolvedValueOnce({ ok: false, word: 'key-conflict' });
      await openComposer('plan');
      type('first words');
      await click();
      await click();
      await click();
      const ids = idsSent();
      expect(ids).toHaveLength(3);
      expect(ids[1]).toBe(ids[0]);
      expect(ids[2]).not.toBe(ids[0]);
    });
  });
  it('calls onSent through a re-read of the list after an accept', async () => {
    await openComposer('plan');
    list.mockClear();
    type('a note');
    await act(async () => { fireEvent.click(sendButton()); });
    await settle();
    expect(list).toHaveBeenCalledTimes(1);
  });
});

describe('a re-listing that moves the pin never drops an open composer (F2)', () => {
  const SRC = '# Intro\n\n## Plan\n';
  const MOVED: DocPin = { ...PIN, commit: 'b'.repeat(40) } as DocPin;
  /** A file slot as the page head hands it: the same blob and the same text, read at `pin`. */
  const slotAt = (pin: DocPin, text = SRC): FileSlot => ({
    s: 'ok', pin, receivedAt: 1,
    answer: {
      ok: true, contentClass: 'markdown', from: 'ccd',
      show: { v: 1, verb: 'docs-show', ok: true, elapsedMs: 1, source: 'committed', section: 'specs', path: 'a.md', size: text.length, sha256: 'c'.repeat(64), encoding: 'utf8', text },
    },
  } as FileSlot);
  const tree = (file: FileSlot): ReactNode => (
    <div onKeyDown={parentKey}><DocCommentsMount project="project-a" path="a.md" file={file} body={{ kind: 'reader' }} place={null} open /></div>
  );
  async function openThrough(file: FileSlot): Promise<ReturnType<typeof render>> {
    const view = render(tree(file));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    await screen.findByText('Comment on this section');
    await settle();
    return view;
  }

  it('keeps the sheet, the text, the picked section and the request id, and sends with the pin it opened on', async () => {
    send.mockResolvedValueOnce({ ok: false, word: 'unavailable' });
    const view = await openThrough(slotAt(PIN));
    fireEvent.change(sectionSelect(), { target: { value: '5-5' } });
    type('my words');
    await act(async () => { fireEvent.click(sendButton()); });
    const asked = dest.mock.calls.length;
    view.rerender(tree(slotAt(MOVED)));
    await settle();
    // A pin that moved only in its commit has the same destination query, so it is not asked again (SC5.0d).
    expect(dest.mock.calls.length).toBe(asked);
    expect(screen.getByText('Comment on this section')).toBeTruthy();
    expect(textArea().value).toBe('my words');
    expect(sectionSelect().value).toBe('5-5');
    await act(async () => { fireEvent.click(sendButton()); });
    const calls = send.mock.calls.map((c: unknown[]) => c[0] as { requestId: string; pin: DocPin; section: unknown });
    expect(calls).toHaveLength(2);
    expect(calls[0]!.pin).toEqual(PIN);
    expect(calls[1]!.pin).toEqual(PIN);
    expect(calls[1]!.requestId).toBe(calls[0]!.requestId);
    expect(calls[1]!.section).toMatchObject({ line: 5, lineEnd: 5 });
  });
  it('reads the list again after an accepted send, so the reader sees the comment', async () => {
    const view = await openThrough(slotAt(PIN));
    view.rerender(tree(slotAt(MOVED)));
    await settle();
    fireEvent.change(sectionSelect(), { target: { value: '1-1' } });
    type('my words');
    list.mockClear();
    await act(async () => { fireEvent.click(sendButton()); });
    await settle();
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenLastCalledWith('project-a', 'specs', 'a.md');
  });
  it('runs the headings job once while the composer is open, and over the new source on the next open after a close', async () => {
    const view = await openThrough(slotAt(PIN));
    expect(headings).toHaveBeenCalledTimes(1);
    view.rerender(tree(slotAt(MOVED, '# Other\n\n## Part\n')));
    await settle();
    expect(headings).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(textArea(), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('Comment on this section')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    await screen.findByText('Comment on this section');
    expect(headings).toHaveBeenCalledTimes(2);
    expect(headings.mock.calls[1]![0]).toBe('# Other\n\n## Part\n');
  });
  it('does not run the job again on a later open when the source is the one it ran over', async () => {
    const view = await openThrough(slotAt(PIN));
    fireEvent.keyDown(textArea(), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('Comment on this section')).toBeNull());
    view.rerender(tree(slotAt(MOVED)));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    await screen.findByText('Comment on this section');
    expect(headings).toHaveBeenCalledTimes(1);
  });
});

describe('the list of this console\'s comments', () => {
  const rows: DocCommentListRow[] = [
    ROW,
    { ...ROW, id: 2, state: 'read', readAt: 2, text: 'second words', label: 'Plan', line: 5, lineEnd: 5 },
    { ...ROW, id: 3, state: 'answered', answeredAt: 3, text: 'third words', answer: 'the answer words', label: 'Plan', line: 9, lineEnd: 9 },
    { ...ROW, id: 4, text: 'ended words', label: 'Ending', programmeEnded: true, coordinator: 'lane-b' },
    { ...ROW, id: 5, text: 'led words', label: 'Led', coordinator: 'lane-b' },
    { ...ROW, id: 6, state: 'answered', answeredAt: 3, text: null, answer: null, erasedAt: 9, label: 'Gone' },
  ];
  it('gives an earlier day\'s comment its date, and today\'s its time only (review of SC4.2, M4)', () => {
    const now = new Date(2026, 11, 2, 15, 0).getTime();
    const today = new Date(2026, 11, 2, 9, 5).getTime();
    const before = new Date(2026, 10, 28, 9, 5).getTime();
    render(<CommentList comments={[{ ...ROW, at: today }, { ...ROW, id: 2, at: before, label: 'Other' }]} onNotify={() => {}} now={now} />);
    expect(screen.getByText('09:05')).toBeTruthy();
    expect(screen.getByText('2026-11-28 09:05')).toBeTruthy();
  });
  it('draws nothing for an empty list', () => {
    const { container } = render(<CommentList comments={[]} onNotify={() => {}} />);
    expect(container.textContent).toBe('');
  });
  it('shows the three states with their words, and the erased note', () => {
    render(<CommentList comments={rows} onNotify={() => {}} />);
    expect(screen.getByText('Comments from this console')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(rows.length);
    expect(screen.getAllByText('Queued').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Read')).toHaveLength(1);
    expect(screen.getAllByText('Answered')).toHaveLength(2);
    for (const w of ['first words', 'second words', 'third words', 'the answer words']) expect(screen.getByText(w)).toBeTruthy();
    expect(screen.getByText('Its words were erased.')).toBeTruthy();
    expect(screen.getAllByText('§ Plan (line 5)').length + screen.getAllByText('§ Plan (line 9)').length).toBe(2);
  });
  it('says an ended programme and a hand-over, and offers Notify only where it can act', () => {
    const onNotify = vi.fn();
    render(<CommentList comments={rows} onNotify={onNotify} />);
    expect(screen.getByText('sent to lane-a; the programme has ended')).toBeTruthy();
    expect(screen.getByText('sent to lane-a, now led by lane-b')).toBeTruthy();
    const ended = screen.getByText('ended words').closest('li')!;
    expect(within(ended).queryByRole('button')).toBeNull();
    const led = screen.getByText('led words').closest('li')!;
    fireEvent.click(within(led).getByRole('button', { name: 'Notify the coordinator now' }));
    expect(onNotify).toHaveBeenCalledWith(5);
    expect(screen.getAllByRole('button', { name: 'Notify the coordinator now' })).toHaveLength(2);
  });
  it('shows a notify outcome beside its row and disables the button while busy', () => {
    render(<CommentList comments={[ROW]} onNotify={() => {}} notifyState={{ 1: { busy: true, said: 'Notified lane-a.' } }} />);
    expect((screen.getByRole('button', { name: 'Notify the coordinator now' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Notified lane-a.')).toBeTruthy();
  });
  it('notifies through the api, says so and reads the list again', async () => {
    list.mockResolvedValue({ ok: true, value: { ok: true, comments: [ROW], more: false } });
    mount();
    await settle();
    list.mockClear();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Notify the coordinator now' })); });
    await settle();
    expect(notify).toHaveBeenCalledWith(1);
    expect(screen.getByText('Notified lane-a.')).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(1);
  });
  it('says a replay is already notified and a refusal in words', async () => {
    list.mockResolvedValue({ ok: true, value: { ok: true, comments: [ROW], more: false } });
    notify.mockResolvedValueOnce({ ok: true, value: { ok: true, id: 1, sentTo: 'lane-a', notifiedAt: 2, replay: true } });
    mount();
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Notify the coordinator now' })); });
    await settle();
    expect(screen.getByText('Already notified.')).toBeTruthy();
    notify.mockResolvedValueOnce({ ok: false, word: 'not-queued' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Notify the coordinator now' })); });
    await settle();
    expect(screen.getByText('This comment has been read already, or its words were erased.')).toBeTruthy();
  });
});

describe('text is drawn as text, never as Markdown or HTML', () => {
  const NASTY = '**x** <b>y</b>\n```js\nz\n```';
  it('draws a comment, its answer and a label literally in the list', () => {
    const { container } = render(
      <CommentList comments={[{ ...ROW, text: NASTY, answer: '*a* <i>b</i>', state: 'answered', answeredAt: 2, label: '`code` <u>t</u>' }]} onNotify={() => {}} />,
    );
    expect(container.textContent).toContain('**x** <b>y</b>');
    expect(container.textContent).toContain('```js');
    expect(container.textContent).toContain('*a* <i>b</i>');
    expect(container.textContent).toContain('`code` <u>t</u>');
    expect(container.querySelector('strong, b, i, u, em, pre, code')).toBeNull();
  });
  it('keeps the same text literal in the composer and in the status after a send', async () => {
    send.mockResolvedValueOnce({ ok: true, value: { ...RECEIPT, sentTo: '**lane** <b>x</b>' } });
    await openComposer('plan');
    type(NASTY);
    expect(textArea().value).toBe(NASTY);
    await act(async () => { fireEvent.click(sendButton()); });
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Queued: sent to **lane** <b>x</b>.');
    expect(dialog.querySelector('strong, b, pre, code')).toBeNull();
  });
});

describe('Escape', () => {
  it('closes the composer and stops at the component, so a panel around it stays open', async () => {
    await openComposer('plan');
    fireEvent.keyDown(textArea(), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('Comment on this section')).toBeNull());
    expect(parentKey).not.toHaveBeenCalled();
  });
  it('lets a key pressed inside the component itself bubble as before', async () => {
    mount();
    await settle();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Comment' }), { key: 'Escape' });
    expect(parentKey).toHaveBeenCalledTimes(1);
  });
});
