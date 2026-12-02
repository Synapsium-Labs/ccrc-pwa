// The composer for a comment on one section (section comments SC4.2; spec 2026-11-30 §3, §5, §6). Ring L4 over @overlord/ui's
// `Sheet`: it draws the section select, the preview of who receives the comment, the text box and Send, and makes the one send
// call; every word and decision (the choices, the sentences, the key, the room left) is `commentWords.ts`'s.
//
// THE SECTION IS NEVER GUESSED: the composer starts on the heading the page's own fragment named when it opened
// (`explicitHeading`, the place read once) or on "Choose a section", and only the reader's own pick moves it. Send stays off
// until a section is chosen and the text passes the text rule (`admitNoteText`); the box holds the raw text, which the server
// runs the rule on again.
//
// A REFUSED SEND, OR ONE WHOSE OUTCOME IS UNKNOWN, KEEPS THE TEXT: in the box, and in the tab's storage under `draftKey` (the value
// holds the text, the request id and the record of unknown-outcome sends; the key holds the pin and the lines only). The record
// stays with the text, across a later refusal and a close and reopen, until a send is accepted, which removes the key. The request
// id is minted once per comment and reused on a retry while the text and the section are what the last attempt sent; an edit of
// either mints a new one.
//
// EVERY WORD A PERSON OR THE SERVER WROTE is a React text child: no raw HTML, no Markdown component. No log line, URL or key
// carries the text, a label or an answer.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Select, Sheet } from '@overlord/ui';
import { DOC_COMMENT_TEXT_MAX, type DocCommentReceipt } from '../../../../shared/docComments';
import type { DocPin } from '../../../../shared/docs';
import { admitNoteText } from '../../../../shared/plainNote';
import { api } from '../../lib/api';
import { readKey, removeKey, tabStorage, writeKey } from '../../lib/storage';
import type { RenderedHeading } from '../../lib/renderTree';
import { fillSentence } from '../docsText';
import { COMMENT_STACK } from './CommentList';
import {
  COMMENT_TEXT, counterLine, draftKey, explicitHeading, headingChoices, maybeSecondComment, mintRequestId, outcomeUnknown, pinShort, readDraft,
  sendRefusalSentence, withUnknown, type SentFor,
} from './commentWords';

/** The headings job's state, as the composer is told it. */
export type HeadingsState =
  | { readonly s: 'loading' }
  | { readonly s: 'ready'; readonly headings: readonly RenderedHeading[] }
  | { readonly s: 'failed' };

const NO_HEADINGS: readonly RenderedHeading[] = [];

/** The request id of the last attempt, with what it was sent for (`key`: the draft key, so the pin and the lines). */
interface Attempt { readonly id: string; readonly text: string; readonly key: string }

const mint = (): string => mintRequestId((n) => crypto.getRandomValues(new Uint8Array(n)));

export function CommentSheet(p: {
  readonly project: string;
  readonly pin: DocPin;
  readonly headings: HeadingsState;
  readonly place: string | null;
  readonly to: { readonly programme: string; readonly coordinator: string };
  readonly onClose: () => void;
  readonly onSent: (r: DocCommentReceipt) => void;
  readonly onDestination?: () => void;
  /** Why the document has no destination now (asked again after `owner-changed`): Send is off and this is said. */
  readonly off?: string | null;
  /** The destination is being asked now (again after `owner-changed`, or for a moved pin): Send is off and the recipient line says so. */
  readonly asking?: boolean;
}): ReactNode {
  const list = p.headings.s === 'ready' ? p.headings.headings : NO_HEADINGS;
  const choices = useMemo(() => headingChoices(list), [list]);
  // The reader's own pick (null: not touched yet, so the page's explicit place stands; '' is "Choose a section").
  const [picked, setPicked] = useState<string | null>(null);
  // The page's place is read ONCE, when the composer opens (this component mounts at the open): a Back or Forward under typed text
  // never moves the select. The explicit heading is taken from that place as soon as the headings are ready.
  const [openPlace] = useState(p.place);
  const explicit = explicitHeading(openPlace, list);
  const key = picked ?? (explicit === null ? '' : `${explicit.line}-${explicit.lineEnd}`);
  const heading = list.find((h) => `${h.line}-${h.lineEnd}` === key) ?? null;
  const [text, setText] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<DocCommentReceipt | null>(null);
  const attempt = useRef<Attempt | null>(null);
  // What the last send was made for, when its outcome is unknown (no answer, or one that could not be read).
  // Every such send since the last accepted one: a refusal of a later send does not clear them, and they are saved with the draft.
  const [unknown, setUnknown] = useState<readonly SentFor[]>([]);
  const selectId = useId();

  // Opening on a section, or moving to one, with an empty box: a draft saved for it comes back, text and request id.
  useEffect(() => {
    if (heading === null || text !== '') return;
    const where = draftKey(p.pin, heading.line, heading.lineEnd);
    const draft = readDraft(readKey(where, tabStorage));
    if (draft === null) return;
    attempt.current = { id: draft.requestId, text: draft.text, key: where };
    setText(draft.text);
    setUnknown((u) => draft.unknown.reduce(withUnknown, u));
    // `text` is read, not a trigger: a draft restores into an empty box only when the section changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, heading?.line, heading?.lineEnd]);

  const maybeSecond = maybeSecondComment(unknown, heading === null ? null : { text, key: draftKey(p.pin, heading.line, heading.lineEnd) });
  const canSend = heading !== null && !busy && sent === null && p.off == null && p.asking !== true && admitNoteText(text, DOC_COMMENT_TEXT_MAX).ok;

  const send = async (): Promise<void> => {
    if (heading === null || !canSend) return;
    // The attempt is keyed by the pin the composer opened on and the lines. The composer sends that pin, so a pin that moves under
    // it changes nothing it sends; an edited text or another section takes a new id.
    const where = draftKey(p.pin, heading.line, heading.lineEnd);
    const prior = attempt.current;
    const id = prior !== null && prior.text === text && prior.key === where ? prior.id : mint();
    attempt.current = { id, text, key: where };
    setBusy(true);
    setStatus(null);
    const a = await api.sendDocComment({
      requestId: id, project: p.project, pin: p.pin, section: { line: heading.line, lineEnd: heading.lineEnd, level: heading.level },
      expect: { programme: p.to.programme, coordinator: p.to.coordinator }, text,
    });
    setBusy(false);
    if (a.ok) {
      removeKey(where, tabStorage);
      setSent(a.value);
      setStatus(fillSentence(COMMENT_TEXT.accepted, { a: a.value.sentTo }));
      p.onSent(a.value);
      return;
    }
    setStatus(sendRefusalSentence(a.word, a.programmes === undefined ? {} : { programmes: a.programmes }));
    // Only an accepted send clears the record; a refusal the server answered for this send leaves the earlier unknown ones.
    const kept = outcomeUnknown(a.word) ? withUnknown(unknown, { text, key: where }) : unknown;
    setUnknown(kept);
    // A key-conflict means the id is spent on other content: the retry, and the kept draft, take a new one.
    const keep = a.word === 'key-conflict' ? mint() : id;
    attempt.current = { id: keep, text, key: where };
    writeKey(where, JSON.stringify({ requestId: keep, text, unknown: kept }), tabStorage);
    if (a.word === 'owner-changed') p.onDestination?.();
  };

  return (
    <Sheet
      open
      onClose={p.onClose}
      title={COMMENT_TEXT.title}
      footer={
        sent === null
          ? <Button variant="primary" disabled={!canSend} onClick={() => { void send(); }}>{busy ? COMMENT_TEXT.sending : COMMENT_TEXT.send}</Button>
          : <Button variant="ghost" onClick={p.onClose}>{COMMENT_TEXT.close}</Button>
      }
    >
      <div className={COMMENT_STACK}>
        <label className="docs-row-name" htmlFor={selectId}>{COMMENT_TEXT.section}</label>
        <Select
          id={selectId} value={key} disabled={p.headings.s !== 'ready' || sent !== null}
          onChange={(e) => setPicked(e.target.value)}
        >
          <option value="">{COMMENT_TEXT.chooseSection}</option>
          {choices.map((c) => <option key={c.key} value={c.key}>{c.text}</option>)}
        </Select>
        {p.headings.s === 'failed' && <span className="docs-row-note">{COMMENT_TEXT.noSections}</span>}
        <span className="docs-row-note">{fillSentence(COMMENT_TEXT.readAt, { short: pinShort(p.pin) })}</span>
        {p.off == null && (
          <>
            <span className="docs-row-name">{COMMENT_TEXT.to}</span>
            <span className="docs-row-note">
              {p.asking === true ? COMMENT_TEXT.checking : fillSentence(COMMENT_TEXT.toLine, { programme: p.to.programme, session: p.to.coordinator })}
            </span>
          </>
        )}
        <textarea
          className="docs-comment-text" rows={6} value={text} placeholder={COMMENT_TEXT.placeholder} disabled={sent !== null}
          aria-label={COMMENT_TEXT.action} onChange={(e) => setText(e.target.value)}
        />
        <span className="docs-row-note">{counterLine(text)}</span>
        {p.off != null && sent === null && <p className="docs-note">{p.off}</p>}
        {p.off != null && p.asking !== true && sent === null && p.onDestination !== undefined && (
          <Button variant="ghost" onClick={p.onDestination}>{COMMENT_TEXT.checkAgain}</Button>
        )}
        {maybeSecond && sent === null && <p className="docs-note">{COMMENT_TEXT.maybeSecond}</p>}
        <p className="docs-note" role="status">{status}</p>
      </div>
    </Sheet>
  );
}
