// The composer for a comment on one section (section comments SC4.2; spec 2026-11-30 §3, §5, §6). Ring L4 over @overlord/ui's
// `Sheet`: it draws the section select, the preview of who receives the comment, the text box and Send, and makes the one send
// call; every word and decision (the choices, the sentences, the key, the room left) is `commentWords.ts`'s.
//
// THE SECTION IS NEVER GUESSED: the composer starts on the heading the page's own fragment named when it opened
// (`explicitHeading`, the place read once) or on "Choose a section", and only the reader's own pick moves it. Send stays off
// until a section is chosen and the text passes the text rule (`admitNoteText`); the box holds the raw text, which the server
// runs the rule on again.
//
// THE TEXT IS KEPT WHILE IT IS TYPED: in the tab's storage under `draftKey` (one key per document place, its pin less the version;
// the value holds the text, the section, the last send's attempt, the record of unknown-outcome sends, each with the request id it
// was sent with, the version it was typed on, and the digest of the chosen section's own source text and its heading path). It is
// read ONCE, when the composer opens (state initialisers, before any write), and written as the text or the section changes, before
// each send's request leaves and after its answer. A draft typed on ANOTHER VERSION of the document (D-9281) is not shown at once:
// the composer opens with the box empty and off, writes nothing, and waits for this version's headings; then `draftAcrossVersions`
// decides what comes back (the text and the section only where a section's own bytes and heading path are unchanged, with a note
// asking the person to check when more than one section matches; never the attempt; every unknown send as an earlier one, which
// always warns and whose id is not sent again). A headings job that fails decides nothing: the composer goes on waiting, and the
// stored draft stays as it was for an opening whose job succeeds.
// Emptied text with no attempt and no unknown record removes the key; an accepted send removes it. The saved section wins over
// the page's place, and the composer says so. The request id is minted once per comment and reused on a retry (also after a
// reopen) while the text and the section are what the last attempt sent, and for an unknown send's own words and section the id
// that send was sent with is reused too, even after other sends in between; an edit to words and a section no send was made for
// mints a new one. An id the server answers `key-conflict` for is spent: no unknown record keeps it.
// A SEND IS SAVED BEFORE IT LEAVES: the attempt and the send's entry in the unknown record are written before the request goes,
// so a send whose answer is never seen (a close or a reload while it is out; Back still closes) counts as an unknown outcome:
// the reopen reuses the id for the same words and warns for edited ones. A late answer for a composer that has closed never
// overwrites newer words: it touches the stored draft only while that is still exactly what this sheet last wrote. It never
// removes an entry from the record of unknown sends either (`recordAfterAnswer`): a later opening may have sent the same words
// with the same id, and a refusal of this request says nothing of that one. A refusal that arrives after more typing saves the
// words as they are now (at the close, for a closed sheet), with the attempt describing what was sent. A write the tab's store
// refuses is not taken as written, and the composer says the text is not kept.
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
  COMMENT_TEXT, counterLine, draftAcrossVersions, draftKey, draftNoteFor, draftVersion, explicitHeading, headingChoices, headingPath, maybeSecondComment,
  mintRequestId, parseSectionKey, pinShort, readDraft, recordAfterAnswer, sectionDigest, sectionKey, sendRefusalSentence, unknownIdFor,
  withUnknown, type SectionLines, type SentFor,
} from './commentWords';

/** The headings job's state, as the composer is told it. */
export type HeadingsState =
  | { readonly s: 'loading' }
  | { readonly s: 'ready'; readonly headings: readonly RenderedHeading[] }
  | { readonly s: 'failed' };

const NO_HEADINGS: readonly RenderedHeading[] = [];

/** The request id of the last attempt, with what it was sent for (its text and the section's lines). */
interface Attempt { readonly id: string; readonly text: string; readonly lines: SectionLines }

const mint = (): string => mintRequestId((n) => crypto.getRandomValues(new Uint8Array(n)));

export function CommentSheet(p: {
  readonly project: string;
  readonly pin: DocPin;
  /** The Markdown source the composer opened on (the headings job ran over it): a section's own bytes are read from it. */
  readonly source: string;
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
  // The saved draft is read ONCE, here, when the composer opens, before any write; the pin is the one the composer opened on.
  const [store] = useState(() => {
    const where = draftKey(p.project, p.pin);
    const version = draftVersion(p.pin);
    const draft = readDraft(readKey(where, tabStorage));
    return { where, version, draft, other: draft !== null && draft.version !== version };
  });
  // A draft of this version comes back whole, now; one of another version only once `draftAcrossVersions` has decided (D-9281).
  const saved = store.other ? null : store.draft;
  // Whether a draft of another version waits for this version's headings: the box is empty and off, and nothing is written.
  const [waiting, setWaiting] = useState(store.other);
  // The section the kept draft names (null: none), its digest and heading path when they are known without the headings, and
  // whether more than one section read the same as the one chosen when the draft came across a commit (`twin`: the composer asks
  // the person to check the section). The mark is kept with the stored draft until the person picks a section, even after a later
  // commit leaves one match, so a reopen on this version reads it back (reviews 4798 F2, 5549 F6).
  const [restored, setRestored] = useState<{ key: string; digest: string | null; path: readonly string[] | null; twin: boolean } | null>(() =>
    saved?.lines == null ? null : { key: sectionKey(saved.lines.line, saved.lines.lineEnd), digest: saved.digest, path: saved.path, twin: saved.twin });
  const savedKey = restored?.key ?? null;
  // The reader's own pick, or the saved draft's section (it wins over the page's place); null: neither, so the place stands.
  const [picked, setPicked] = useState<string | null>(savedKey);
  // The page's place is read ONCE, when the composer opens (this component mounts at the open): a Back or Forward under typed text
  // never moves the select. The explicit heading is taken from that place as soon as the headings are ready.
  const [openPlace] = useState(p.place);
  const explicit = explicitHeading(openPlace, list);
  const key = picked ?? (explicit === null ? '' : sectionKey(explicit.line, explicit.lineEnd));
  const heading = list.find((h) => sectionKey(h.line, h.lineEnd) === key) ?? null;
  const [text, setText] = useState(saved?.text ?? '');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<DocCommentReceipt | null>(null);
  const attempt = useRef<Attempt | null>(saved?.attempt == null ? null : { id: saved.attempt.requestId, text: saved.attempt.text, lines: saved.attempt.lines });
  // What the last send was made for, when its outcome is unknown (no answer, or one that could not be read).
  // Every such send since the last accepted one: a refusal of a later send does not clear them, and they are saved with the draft.
  const [unknown, setUnknown] = useState<readonly SentFor[]>(saved?.unknown ?? []);
  const selectId = useId();

  // The words and the section as they are NOW (read by a send's answer, which may come after more typing), and whether this
  // sheet is still mounted (an answer after a close touches no state).
  const latest = useRef({ text, key });
  latest.current = { text, key };
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  /** Section `k`'s digest of its own source text and its heading path on this version: from the headings once they are ready, else
   *  the kept draft's own while `k` is its section (nulls: no section, or not known yet). */
  const identityOf = (k: string): { digest: string | null; path: readonly string[] | null } => {
    const lines = parseSectionKey(k);
    if (lines === null) return { digest: null, path: null };
    if (p.headings.s === 'ready') {
      return { digest: sectionDigest(p.source, p.headings.headings, lines.line), path: headingPath(p.headings.headings, lines.line) };
    }
    return restored !== null && restored.key === k ? { digest: restored.digest, path: restored.path } : { digest: null, path: null };
  };
  /** The draft's stored value: null when nothing stands (no text, no attempt, no unknown send), else the whole value, with the
   *  version it is typed on, its section's digest and heading path, and the several-match mark while `k` is still the kept section. */
  const draftValue = (t: string, k: string, a: Attempt | null, u: readonly SentFor[]): string | null =>
    t === '' && a === null && u.length === 0 ? null : JSON.stringify({
      text: t, lines: parseSectionKey(k), attempt: a === null ? null : { requestId: a.id, text: a.text, lines: a.lines }, unknown: u,
      version: store.version, ...identityOf(k), twin: restored !== null && restored.key === k && restored.twin,
    });
  // The value this sheet last wrote (null: it removed the key, wrote nothing yet, or the store refused its last write): an answer
  // after a close compares storage with it, so words this sheet kept after its Send still count as its own, and only a later
  // composer's are "newer". A write the store refused is not recorded as written (review 4679 M3): what the store holds then is
  // not this sheet's, so a late answer leaves it alone.
  const lastWritten = useRef<string | null>(null);
  // Whether the store refused the last write or removal: the composer then says the text is not kept (`COMMENT_TEXT.unkept`), until
  // a later write succeeds (review 4775 F10).
  const [unkept, setUnkept] = useState(false);
  // Writes the draft (removing the key when nothing stands).
  const save = (t: string, k: string, a: Attempt | null, u: readonly SentFor[]): void => {
    const v = draftValue(t, k, a, u);
    const done = v === null ? removeKey(store.where, tabStorage) : writeKey(store.where, v, tabStorage);
    lastWritten.current = done ? v : null;
    if (alive.current) setUnkept(!done);
  };
  // A draft of another version, once this version's headings are ready: what comes back is `draftAcrossVersions`'s, and only then
  // does the composer write (D-9281). A headings job that failed decided nothing (review 4775 F3): the composer goes on waiting, the
  // box empty and off, and the stored draft is neither read, removed nor overwritten; the job runs again at the next opening, and
  // a success there decides.
  useEffect(() => {
    if (!waiting || p.headings.s !== 'ready' || store.draft === null) return;
    const d = draftAcrossVersions(store.draft, p.source, p.headings.headings);
    const k = d.lines === null ? null : sectionKey(d.lines.line, d.lines.lineEnd);
    setText(d.text);
    setPicked(k);
    setRestored(k === null ? null : { key: k, digest: null, path: null, twin: d.twin });
    setUnknown(d.unknown);
    setWaiting(false);
    // The draft is read once, and the source is the one the composer opened on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, p.headings]);
  // As the text or the section changes, and once the headings are known (the section's digest is written then); never while a
  // draft of another version waits (an accepted send has removed the key and writes no more).
  useEffect(() => {
    if (sent === null && !waiting) save(text, key, attempt.current, unknown);
    // `save` only closes over the fixed key, the source and the headings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, key, unknown, sent, waiting, p.headings]);

  const maybeSecond = maybeSecondComment(unknown, heading === null ? null : { text, key });
  // Which note stands over the kept section is `draftNoteFor`'s choice (review 4798 F2, F10): drawn here, decided there.
  const draftNote = draftNoteFor({
    savedKey, key, ready: p.headings.s === 'ready', twin: restored?.twin === true, sent: sent !== null,
    explicitKey: explicit === null ? null : sectionKey(explicit.line, explicit.lineEnd),
  });
  const canSend = heading !== null && !busy && !waiting && sent === null && p.off == null && p.asking !== true && admitNoteText(text, DOC_COMMENT_TEXT_MAX).ok;

  const send = async (): Promise<void> => {
    if (heading === null || !canSend) return;
    // The attempt is keyed by the pin the composer opened on and the lines. The composer sends that pin, so a pin that moves under
    // it changes nothing it sends; an edited text or another section takes a new id.
    const where = sectionKey(heading.line, heading.lineEnd);
    const lines = { line: heading.line, lineEnd: heading.lineEnd };
    const prior = attempt.current;
    // The id: the last attempt's when it was sent for these words and this section; else the id an unknown send of exactly these
    // words and this section was sent with (the server replays it and makes no second comment); else a new one.
    const id = prior !== null && prior.text === text && sectionKey(prior.lines.line, prior.lines.lineEnd) === where
      ? prior.id : unknownIdFor(unknown, text, where) ?? mint();
    const sentText = text;
    attempt.current = { id, text: sentText, lines };
    // The attempt and its send are in the saved draft BEFORE the request leaves: a send whose answer is never seen (a close, a
    // reload) is an unknown outcome, so a reopen reuses the id for the same words and warns for edited ones.
    const pre = unknown;
    const pending = withUnknown(pre, { text: sentText, key: where, requestId: id });
    setUnknown(pending);
    save(sentText, where, attempt.current, pending);
    setBusy(true);
    setStatus(null);
    const a = await api.sendDocComment({
      requestId: id, project: p.project, pin: p.pin, section: { line: heading.line, lineEnd: heading.lineEnd, level: heading.level },
      expect: { programme: p.to.programme, coordinator: p.to.coordinator }, text: sentText,
    });
    // A key-conflict means the id is spent on other content: the retry, and the kept draft, take a new one, and no unknown
    // record keeps the spent id (it loses it; the entry stays, so the warning rule is as before).
    const keepId = !a.ok && a.word === 'key-conflict' ? mint() : id;
    const open = alive.current;
    // What the record keeps is `recordAfterAnswer`'s: only an accepted send clears it, and a composer that has closed never
    // removes an entry (another opening may have sent the same id since).
    const kept = recordAfterAnswer(a.ok ? { ok: true } : { ok: false, word: a.word }, pre, pending, id, open) ?? [];
    if (!open) {
      // The composer has closed: the answer writes only over what this sheet itself last wrote, never over newer words a later
      // composer on the same version has kept since; a refusal keeps this sheet's words as they were at its close.
      const own = lastWritten.current;
      if (own !== null && readKey(store.where, tabStorage) === own) {
        if (a.ok) removeKey(store.where, tabStorage);
        else save(latest.current.text, latest.current.key, { id: keepId, text: sentText, lines }, kept);
      }
      if (a.ok) p.onSent(a.value);
      else if (a.word === 'owner-changed') p.onDestination?.();
      return;
    }
    setBusy(false);
    if (a.ok) {
      if (!removeKey(store.where, tabStorage)) setUnkept(true);
      setSent(a.value);
      setStatus(fillSentence(COMMENT_TEXT.accepted, { a: a.value.sentTo }));
      p.onSent(a.value);
      return;
    }
    setStatus(sendRefusalSentence(a.word, a.programmes === undefined ? {} : { programmes: a.programmes }));
    setUnknown(kept);
    // The attempt describes the request that was sent; the draft keeps the words as they are now.
    attempt.current = { id: keepId, text: sentText, lines };
    save(latest.current.text, latest.current.key, attempt.current, kept);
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
          id={selectId} value={key} disabled={p.headings.s !== 'ready' || sent !== null || waiting}
          onChange={(e) => {
            // The person's own pick ends the several-match mark: the section is theirs now (review 4798 F2).
            setPicked(e.target.value);
            setRestored((r) => (r === null || !r.twin ? r : { ...r, twin: false }));
          }}
        >
          <option value="">{COMMENT_TEXT.chooseSection}</option>
          {choices.map((c) => <option key={c.key} value={c.key}>{c.text}</option>)}
        </Select>
        {draftNote === 'chosen-then' && <p className="docs-note">{COMMENT_TEXT.draftSection}</p>}
        {draftNote === 'twin' && <p className="docs-note">{COMMENT_TEXT.draftTwin}</p>}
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
          className="docs-comment-text" rows={6} value={text} placeholder={COMMENT_TEXT.placeholder} disabled={sent !== null || waiting}
          aria-label={COMMENT_TEXT.action} onChange={(e) => setText(e.target.value)}
        />
        <span className="docs-row-note">{counterLine(text)}</span>
        {p.off != null && sent === null && <p className="docs-note">{p.off}</p>}
        {p.off != null && p.asking !== true && sent === null && p.onDestination !== undefined && (
          <Button variant="ghost" onClick={p.onDestination}>{COMMENT_TEXT.checkAgain}</Button>
        )}
        {maybeSecond && sent === null && <p className="docs-note">{COMMENT_TEXT.maybeSecond}</p>}
        {unkept && sent === null && <p className="docs-note">{COMMENT_TEXT.unkept}</p>}
        <p className="docs-note" role="status">{status}</p>
      </div>
    </Sheet>
  );
}
