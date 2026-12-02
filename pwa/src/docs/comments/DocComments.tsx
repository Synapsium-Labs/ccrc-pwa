// The Comment action of one document and the list of this console's comments on it (section comments SC4.2; spec 2026-11-30 §3,
// §5, §7). Ring L4: the one component the page head mounts in Page details. It asks who receives comments each time the panel
// opens (`api.docCommentDestination`) and reads this console's comments on the document; the action is disabled and named while
// the destination is unanswered, and disabled with its reason when there is none (no owner, no coordinator, sign-in dark). Tapping
// Comment opens `CommentSheet`, which HOLDS WHAT IT OPENED ON: the pin and the source as they were at the tap, so a send never
// pairs a new pin with heading lines read from another blob (when the blob moved, the server's own refusal keeps the text). The
// tap starts the headings job (`docsRunner.render` with `headings: true`) over that source, unless it already ran over that very
// text; the job is aborted when the component goes away. Notify is `api.renotifyDocComment`, then the list is read again.
//
// ESCAPE: the composer's sheet is portalled, but React bubbles its keydown through this component's root. An Escape whose target
// is outside this root's own DOM stops here, so closing the composer does not also close the Page details panel around it.
//
// BACK CLOSES THE COMPOSER, AND NOTHING ELSE (SC5.3). Each opening (one tap on Comment, never a render or a moved pin) writes one
// history entry at the current address under `docComment` (`router.ts#pushHereWith`) holding a token minted for that opening, and
// registers a composer host with the one dispatcher (`popstate.ts#setComposerHost`) giving the entry's number and the number of the
// entry it was opened over; `historyPlaces.ts#decidePop` decides the pop, and the host only closes. A close that is not a pop's
// (Escape, Close, an accepted send) steps back once off its own entry, if it is still the one shown, and keeps the host until that
// landing, which the decider consumes. Going away steps nothing (whatever unmounts this root owns that history act). A reload with the composer's entry on top loads the page with no composer: the mount steps
// off it once (the saved text comes back when Comment is opened). The session drawer mounts this component only while it is open
// (`DocsDrawer` renders its screen under `open !== null`), so its own mount step-off and this one never both act on one entry.
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { COMPOSER_ENTRY_KEY, composerTokenOf, readEntry } from '../../lib/historyPlaces';
import { setComposerHost } from '../../lib/popstate';
import { pushHereWith } from '../../lib/router';
import type { DocCommentListRow } from '../../../../shared/docComments';
import type { DocPin } from '../../../../shared/docs';
import { utf8Bytes } from '../../../../shared/utf8';
import { api } from '../../lib/api';
import { DOCS_PARSE_BUDGET_MS } from '../../lib/markdownLimits';
import { docsRunner } from '../../lib/markdownRunner';
import { fillSentence } from '../docsText';
import { CommentList, type NotifyState } from './CommentList';
import { CommentSheet, type HeadingsState } from './CommentSheet';
import { destinationQuery } from './commentWire';
import { COMMENT_TEXT, commentOffer, destinationView, refusalSentence, type DestinationView } from './commentWords';
import { docMarkdownSource } from '../DocMarkdown';
import type { ExportBody } from '../exportBody';
import type { FileSlot } from '../useDocsVisit';

/** What the page head mounts in Page details (SC4.3): the action for the document it shows, when `commentOffer` offers it (a
 *  project's Markdown file the library reader shows whole), else nothing. Not keyed by the pin: a re-listing that moves the pin
 *  (same blob, a new commit) must not drop an open composer. A new pin makes `DocComments` ask the destination and read the list
 *  again; the composer holds the pin and source it opened on. */
export function DocCommentsMount(p: {
  readonly project: string;
  readonly path: string;
  readonly file: FileSlot;
  readonly body: ExportBody | null;
  readonly place: string | null;
  readonly open: boolean;
}): ReactNode {
  const { file } = p;
  const body = p.body === null ? null : p.body.kind === 'reader' ? 'reader' : 'other';
  const bytes = file.s === 'ok' ? file.answer.show.size : Number.POSITIVE_INFINITY;
  if (file.s !== 'ok' || !commentOffer({ place: 'project', path: p.path, bytes, body, fileOk: true }).offered) return null;
  const source = docMarkdownSource(file.answer.show);
  if (source.kind !== 'markdown') return null;
  return <DocComments project={p.project} pin={file.pin} source={source.text} place={p.place} open={p.open} />;
}

type Asking = { readonly s: 'asking' };
type To = { readonly programme: string; readonly coordinator: string };
/** What the composer opened on: the pin and the Markdown source as they were at the tap on Comment. */
interface Opened { readonly pin: DocPin; readonly source: string }

/** One opening's entry in the tab's history: its token, whether a close is already stepping back off it, and the host's
 *  unregister (a no-op when no host was registered). */
interface Standing { readonly token: string; closing: boolean; off: () => void }

/** The composer token of the entry this page was found on and stepped off (a reload with the entry on top), so a remount while
 *  that step is on its way does not step twice for the same entry. */
let steppedOff: string | null = null;

/** A token for one opening: unique across page loads. */
function mintToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function DocComments(p: {
  readonly project: string;
  readonly pin: DocPin;
  readonly source: string;
  readonly place: string | null;
  readonly open: boolean;
}): ReactNode {
  const [dest, setDest] = useState<Asking | DestinationView>({ s: 'asking' });
  const [to, setTo] = useState<To | null>(null);
  const [rows, setRows] = useState<readonly DocCommentListRow[]>([]);
  // The composer holds what it opened on (null: closed), so a re-listing that moves the pin neither drops it nor pairs a new pin
  // with heading lines read from another blob.
  const [opened, setOpened] = useState<Opened | null>(null);
  const [headings, setHeadings] = useState<HeadingsState>({ s: 'loading' });
  const [notify, setNotify] = useState<NotifyState>({});
  const noteId = useId();
  // What the asks read: the latest props, so an ask started by an effect or a tap never reads a stale pin.
  const latest = useRef(p);
  latest.current = p;
  // The destination's own query (project, section, path and the pin's branch): a pin that moved only in its commit asks nothing.
  const askQuery = destinationQuery(p.project, p.pin);
  const askSeq = useRef(0);
  const listSeq = useRef(0);
  // The source the headings job last ran over (null: none yet).
  const ranOver = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const askDestination = useCallback(async (): Promise<void> => {
    const seq = ++askSeq.current;
    const a = await api.docCommentDestination(latest.current.project, latest.current.pin);
    if (seq !== askSeq.current) return;
    const v = destinationView(a);
    setDest(v);
    if (v.s === 'ready') setTo({ programme: v.programme, coordinator: v.coordinator });
  }, []);

  const readList = useCallback(async (): Promise<void> => {
    const seq = ++listSeq.current;
    const a = await api.docComments(latest.current.project, latest.current.pin.section, latest.current.pin.path);
    if (seq === listSeq.current && a.ok) setRows(a.value.comments);
  }, []);

  useEffect(() => {
    if (!p.open) return;
    setDest({ s: 'asking' });
    void askDestination();
    void readList();
  }, [p.open, askQuery, askDestination, readList]);

  // Going away: the headings job is aborted, and an answer still out for the destination or the list is dropped.
  useEffect(() => () => { abort.current?.abort(); askSeq.current += 1; listSeq.current += 1; }, []);

  // The composer's entry (SC5.3). `standing` is the opening's entry while it is the tab's to step off; it is set at the tap, and
  // cleared when the host is given up.
  const standing = useRef<Standing | null>(null);
  const release = (s: Standing): void => {
    s.off();
    if (standing.current === s) standing.current = null;
  };
  const begin = (): void => {
    if (standing.current !== null) release(standing.current);
    const token = mintToken();
    const over = readEntry(history.state).idx;
    try {
      pushHereWith(COMPOSER_ENTRY_KEY, token);
    } catch (e) {
      console.warn('ccrc: the comment composer could not add its history entry', e);
    }
    // Read from the entry now shown, never from the push call returning (it can throw after writing the entry).
    if (composerTokenOf(history.state) !== token) return;
    const idx = readEntry(history.state).idx;
    const s: Standing = { token, closing: false, off: () => undefined };
    standing.current = s;
    if (idx === null || over === null) return;
    const mine = { token, idx, over };
    s.off = setComposerHost({
      entry: () => mine,
      // A pop's close, or the landing of this opening's own step back: the host is given up either way.
      close: () => { release(s); setOpened(null); },
    });
  };
  // A close that is not a pop's: with its own entry still on top, one step back (the host stays for the landing).
  const finish = (): void => {
    setOpened(null);
    const s = standing.current;
    if (s === null || s.closing) return;
    if (composerTokenOf(history.state) === s.token) {
      s.closing = true;
      history.back();
    } else {
      release(s);
    }
  };
  // Going away gives the host up and steps nothing: whatever unmounts this root owns the history act (the drawer's close steps off
  // its own entry, a navigation pushed one, a head swapped across the compact width mounts a new root, whose mount step-off below
  // steps off this entry once). A step here as well would be a second `history.back()` before the first lands, and leave the page.
  // An entry left dead is skipped by the decider (`decidePop`'s dead composer entry).
  useEffect(() => () => {
    const s = standing.current;
    if (s !== null) release(s);
  }, []);
  // A reload with the composer's entry on top: the page has no composer, so the mount steps off it, once for that entry.
  useEffect(() => {
    const t = composerTokenOf(history.state);
    if (t === null || standing.current !== null || steppedOff === t) return;
    steppedOff = t;
    history.back();
  }, []);

  // The job runs once per opened source: at a tap on Comment, over the source as it is then, unless it already ran over that very
  // text; a later open after a failure runs it again, and an open over a different source aborts the old job and starts a new one.
  // While the composer is open nothing restarts it.
  const startHeadings = (source: string): void => {
    if (ranOver.current === source && headings.s !== 'failed') return;
    ranOver.current = source;
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setHeadings({ s: 'loading' });
    docsRunner.render(source, { budgetMs: DOCS_PARSE_BUDGET_MS(utf8Bytes(source)), headings: true, signal: ac.signal }).then(
      (out) => { if (!ac.signal.aborted) setHeadings(out.kind === 'headings' ? { s: 'ready', headings: out.headings } : { s: 'failed' }); },
      () => { if (!ac.signal.aborted) setHeadings({ s: 'failed' }); },
    );
  };

  const onNotify = async (id: number): Promise<void> => {
    setNotify((s) => ({ ...s, [id]: { busy: true, said: null } }));
    const a = await api.renotifyDocComment(id);
    const said = a.ok
      ? (a.value.replay ? COMMENT_TEXT.alreadyNotified : fillSentence(COMMENT_TEXT.notified, { a: a.value.sentTo }))
      : refusalSentence(a.word, a.programmes === undefined ? {} : { programmes: a.programmes });
    setNotify((s) => ({ ...s, [id]: { busy: false, said } }));
    await readList();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape' && !e.currentTarget.contains(e.target as Node)) e.stopPropagation();
  };

  const ready = dest.s === 'ready';
  const asking = dest.s === 'asking';
  return (
    <div className="docs-comments" onKeyDown={onKeyDown}>
      <button
        type="button" className="docs-action docs-comment" disabled={!ready}
        aria-label={asking ? `${COMMENT_TEXT.action}: ${COMMENT_TEXT.checking}` : undefined}
        aria-describedby={dest.s === 'off' ? noteId : undefined}
        onClick={() => {
          if (!ready) return;
          startHeadings(p.source);
          // One entry per opening: a tap while the composer already stands (a moved pin replaced nothing) writes none.
          if (opened === null) begin();
          setOpened({ pin: p.pin, source: p.source });
        }}
      >
        {COMMENT_TEXT.action}
      </button>
      {dest.s === 'off' && <small id={noteId} className="docs-action-note">{dest.why}</small>}
      {opened !== null && to !== null && (
        <CommentSheet
          project={p.project} pin={opened.pin} headings={headings} place={p.place} to={to}
          onClose={finish} onSent={() => { void readList(); }} onDestination={() => { setDest({ s: 'asking' }); void askDestination(); }}
          off={dest.s === 'off' ? dest.why : null} asking={asking}
        />
      )}
      <CommentList comments={rows} onNotify={(id) => { void onNotify(id); }} notifyState={notify} />
    </div>
  );
}
