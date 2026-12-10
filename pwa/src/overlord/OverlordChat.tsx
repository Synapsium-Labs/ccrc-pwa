// The chat part of the Overlord place (Overlord W1, the chat, Task 4; plan `docs/superpowers/plans/2026-11-14-overlord-w1/
// w1-chat.md`; spec §4 Table 4a, part 7).
//
// Oldest first, scrolled to the newest: each generation's divider (with its earlier page once asked for), the record's
// messages as operator bubbles with their ticks and marks, the server's line under a message, the current generation's
// transcript rows merged with the record (`chatWords.ts#mergeLive`), every user turn drawn by its origin, a line for each part
// that could not be read (never an empty conversation), and the composer, with the off-the-record toggle before Send.
//
// THE RECORD IS THE ONLY SOURCE OF THE OPERATOR'S WORDS: only an `entry` row holding a `message` is drawn as an operator
// bubble. L4: what is drawn and every sentence are `chatWords.ts`'s, every read and send `useOverlordChat`'s; the part keeps
// only the view's own state (the toggle, the scroll pin, whether a send is on its way) and the guards that pick a row's view.
//
// What it takes as props, so it imports no file another part owns: the port (the shared client's three calls, built in
// `ChatPart.tsx`), the current generation's transcript rows (`ChatItem`, `buildChatItems`'s rows, from the place's session
// stream), and that stream's frames through `subscribe`. The place mounts it through `ChatPart`.
//
// THE TOGGLE resets only when the composer really cleared the box (`onRecordCleared`, review F4): a follow-up typed while an
// off-the-record answer was on its way stays in the box, and stays off the record. It is HELD while a send is on its way
// (disabled, described by `TOGGLE_HELD_WORDS`; review 4084 F2), so the clear that follows never undoes a press made during the
// wait: the privacy direction.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@overlord/ui';
import type { SessionStreamMsg } from '../../../shared/api';
import type { ChatEntry } from '../../../shared/overlordChat';
import { Composer } from '../session/Composer';
import { ChatItemView } from '../session/ChatList';
import type { ChatItem } from '../session/chatItems';
import { ChatDivider } from './ChatDivider';
import { ChatReply } from './ChatReply';
import { ChatServerLine } from './ChatServerLine';
import { ChatTicks } from './ChatTicks';
import { PaneTurn } from './PaneTurn';
import {
  CUT_WORDS, EARLIER_UNREACHABLE_WORDS, GENERATIONS_UNMEASURED_WORDS, MESSAGES_UNMEASURED_WORDS, NO_OVERLORD_WORDS, NO_REPLIES_WORDS,
  OFF_RECORD_WORDS, OLDER_MESSAGES_WORDS, OLDER_PAGE_UNREACHABLE_WORDS, READINESS_UNMEASURED_WORDS, READING_WORDS, REPLIES_UNMEASURED_WORDS,
  SHOW_OLDER_WORDS, TOGGLE_HELD_WORDS, ccrcLineWords, mergeLive, messageLinkWords, replyIdsOf, threadTroubleWords, type ChatRow,
} from './chatWords';
import { genKey, useOverlordChat, type EarlierState, type OverlordChatPort } from './useOverlordChat';
import { isolatedName } from '../fleet/characterWords';
import { useSavedName } from '../lib/character';
import './overlordChat.css';

export interface OverlordChatProps {
  readonly port: OverlordChatPort;
  /** The current generation's transcript rows, oldest first. */
  readonly live: readonly ChatItem[];
  /** The Overlord's session stream, frame by frame; the answer unsubscribes. Absent: only the timer and sends refresh. */
  readonly subscribe?: (onFrame: (msg: SessionStreamMsg) => void) => () => void;
}

function Message({ entry }: { entry: Extract<ChatEntry, { kind: 'message' }> }): ReactNode {
  const { row, ticks } = entry;
  return (
    <article className="oc-msg" aria-label={`Operator message ${row.id}`}>
      <p className="oc-msg-text">{row.text}</p>
      {(row.cut || row.offRecord) && (
        <p className="oc-msg-marks">
          {row.offRecord && <span className="oc-mark">{OFF_RECORD_WORDS}</span>}
          {row.cut && <span className="oc-mark">{CUT_WORDS}</span>}
        </p>
      )}
      <ChatTicks ticks={ticks} />
    </article>
  );
}

function EarlierPage({ state, onMore, sessionId }: { state: EarlierState; onMore: () => void; sessionId: string }): ReactNode {
  return (
    <div className="oc-earlier">
      {state.kind === 'rows' && state.next !== null && (
        <Button variant="ghost" size="fit" className="justify-self-center" onClick={onMore}>Show earlier</Button>
      )}
      {state.rows.map((r) => <Row key={r.key} row={r} sessionId={sessionId} />)}
      {state.kind === 'loading' && <p className="oc-quiet" role="status">{READING_WORDS}</p>}
      {state.kind === 'unreachable' && (
        <p className="oc-quiet" role="status">{EARLIER_UNREACHABLE_WORDS}{state.cause !== null ? ` (${state.cause})` : ''}</p>
      )}
    </div>
  );
}

/** One row that is not a divider. A divider is drawn by the part, which holds its earlier page. */
function Row({ row, sessionId }: { row: ChatRow; sessionId: string }): ReactNode {
  switch (row.kind) {
    case 'entry':
      if (row.entry.kind === 'message') return <Message entry={row.entry} />;
      if (row.entry.kind === 'server-line') return <ChatServerLine text={row.entry.text} />;
      if (row.entry.kind === 'reply') return <ChatReply entry={row.entry} />;
      return null;
    case 'live':
      return <ChatItemView item={row.item} id={sessionId} />;
    case 'pane-turn':
      return <PaneTurn text={row.text} />;
    case 'ccrc-line':
      return <p className="oc-quiet oc-ccrc-line">{ccrcLineWords(row.name)}</p>;
    case 'message-link':
      return <p className="oc-quiet oc-message-link">{messageLinkWords(row.id)}</p>;
    case 'history-text':
      return <p className="oc-history-text">{row.text}</p>;
    case 'untrusted-block':
      return <pre className="oc-untrusted">{row.text}</pre>;
  }
}

export function OverlordChat({ port, live, subscribe }: OverlordChatProps): ReactNode {
  const chat = useOverlordChat(port);
  // The chat names its speaker as the operator named the character (delegated rulings PR 1, choice C5), or as today.
  // A saved name is isolated inside the two sentences (review 4849 F9).
  const savedName = useSavedName();
  const speaker = savedName === null ? 'The Overlord' : isolatedName(savedName);
  const [offRecord, setOffRecord] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  const { noteFrame } = chat;
  useEffect(() => subscribe?.(noteFrame), [subscribe, noteFrame]);

  const t = chat.thread;
  const designated = t !== null && t.designation === 'designated';
  // A reply an earlier generation's page already draws is not drawn again in the thread (`mergeLive`'s third argument).
  const earlierRows = [...chat.earlier.values()].flatMap((s) => s.rows);
  const rows = t === null ? [] : mergeLive(chat.entries, designated ? live : [], replyIdsOf(earlierRows));
  const sessionId = t?.sessionId ?? '';

  // Scrolled to the newest while the reader is at the foot; a reader who scrolled up stays where they are.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el !== null && pinned.current) el.scrollTop = el.scrollHeight;
  }, [rows.length, chat.earlier]);
  // The same pin when the thread's own box changes size (Overlord wave 299, review 4725 F2): the place sizes the chat to the
  // first screen, so a line that appears above it, or a turn of the device, makes the thread shorter or taller under a reader
  // at the foot. A resize moves no scroll position, so `pinned` still says where the reader was.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el === null || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => { if (pinned.current) el.scrollTop = el.scrollHeight; });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // An older page lands above the reader: keep what they were looking at where it was, not the page's new top.
  const anchor = useRef<{ readonly height: number; readonly top: number } | null>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el === null || anchor.current === null || chat.olderLoad === 'loading') return;
    el.scrollTop = anchor.current.top + (el.scrollHeight - anchor.current.height);
    anchor.current = null;
  }, [chat.olderLoad, chat.entries]);
  const showOlder = (): void => {
    const el = scroller.current;
    if (el !== null) anchor.current = { height: el.scrollHeight, top: el.scrollTop };
    chat.showOlder();
  };
  const onScroll = (): void => {
    const el = scroller.current;
    if (el !== null) pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  };

  const [sending, setSending] = useState(false);
  const heldId = useId();
  const record = async (text: string): Promise<'clear' | 'keep'> => {
    setSending(true);
    try { return await chat.send(text, offRecord); } finally { setSending(false); }
  };

  const toggle = (
    <>
      <Button variant={offRecord ? 'primary' : 'ghost'} size="fit" className="flex-none whitespace-nowrap" aria-pressed={offRecord}
        aria-describedby={sending ? heldId : undefined} disabled={!designated || sending} onClick={() => setOffRecord((v) => !v)}>
        Off the record
      </Button>
      {sending && <span id={heldId} className="sr-only">{TOGGLE_HELD_WORDS}</span>}
    </>
  );

  return (
    <section className="oc-chat" aria-label={`Chat with ${speaker}`}>
      <div className="oc-thread" ref={scroller} onScroll={onScroll}>
        {t === null && chat.trouble === null && <p className="oc-quiet" role="status">{READING_WORDS}</p>}
        {t !== null && t.designation === 'none' && <p className="oc-quiet" role="status">{NO_OVERLORD_WORDS}</p>}
        {t !== null && t.messages.kind === 'read' && t.messages.value.more && chat.older === null && (
          <p className="oc-quiet" role="status">{OLDER_MESSAGES_WORDS}</p>
        )}
        {t !== null && t.generations.kind === 'unmeasured' && <p className="oc-unmeasured" role="status">{GENERATIONS_UNMEASURED_WORDS}</p>}
        {chat.older !== null && (
          <div className="oc-older">
            <Button variant="ghost" size="fit" disabled={chat.olderLoad === 'loading'} onClick={showOlder}>{SHOW_OLDER_WORDS}</Button>
            {chat.olderLoad === 'loading' && <p className="oc-quiet" role="status">{READING_WORDS}</p>}
            {chat.olderLoad === 'failed' && <p className="oc-quiet" role="status">{OLDER_PAGE_UNREACHABLE_WORDS}</p>}
          </div>
        )}
        {rows.map((r) => {
          if (r.kind === 'entry' && r.entry.kind === 'divider') {
            const d = r.entry;
            const state = chat.earlier.get(genKey(d.gen));
            return (
              <ChatDivider key={r.key} divider={d} busy={state?.kind === 'loading'}
                onShow={state === undefined || state.kind === 'unreachable' ? () => chat.showEarlier(d.gen) : undefined}>
                {state !== undefined && <EarlierPage state={state} sessionId={sessionId} onMore={() => chat.showEarlier(d.gen)} />}
              </ChatDivider>
            );
          }
          return <Row key={r.key} row={r} sessionId={sessionId} />;
        })}
        {t !== null && t.messages.kind === 'unmeasured' && <p className="oc-unmeasured" role="status">{MESSAGES_UNMEASURED_WORDS}</p>}
        {t !== null && t.replies?.kind === 'unmeasured' && <p className="oc-unmeasured" role="status">{REPLIES_UNMEASURED_WORDS}</p>}
        {t !== null && t.replies === null && designated && <p className="oc-quiet" role="status">{NO_REPLIES_WORDS}</p>}
        {t !== null && t.readiness.kind === 'unmeasured' && <p className="oc-unmeasured" role="status">{READINESS_UNMEASURED_WORDS}</p>}
        {chat.trouble !== null && <p className="oc-quiet" role="status">{threadTroubleWords(chat.trouble, t !== null)}</p>}
      </div>
      {chat.notice !== null && <p className="oc-notice" role="status">{chat.notice}</p>}
      <div className="oc-composer">
        <Composer onRecord={record} onRecordCleared={() => setOffRecord(false)} pending={[]} placeholder={`Message ${speaker}`}
          disabled={!designated} leading={toggle} />
      </div>
    </section>
  );
}
