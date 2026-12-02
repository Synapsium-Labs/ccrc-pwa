// The Comment action of one document and the list of this console's comments on it (section comments SC4.2; spec 2026-11-30 §3,
// §5, §7). Ring L4: the one component the page head mounts in Page details. It asks who receives comments each time the panel
// opens (`api.docCommentDestination`) and reads this console's comments on the document; the action is disabled and named while
// the destination is unanswered, and disabled with its reason when there is none (no owner, no coordinator, sign-in dark). Tapping
// Comment opens `CommentSheet`; the FIRST open on a mount starts the headings job (`docsRunner.render` with `headings: true`) over
// the source it is given, aborted when the component goes away. Notify is `api.renotifyDocComment`, then the list is read again.
//
// ESCAPE: the composer's sheet is portalled, but React bubbles its keydown through this component's root. An Escape whose target
// is outside this root's own DOM stops here, so closing the composer does not also close the Page details panel around it.
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { DocCommentListRow } from '../../../../shared/docComments';
import { docListPinKey, type DocPin } from '../../../../shared/docs';
import { utf8Bytes } from '../../../../shared/utf8';
import { api } from '../../lib/api';
import { DOCS_PARSE_BUDGET_MS } from '../../lib/markdownLimits';
import { docsRunner } from '../../lib/markdownRunner';
import { fillSentence } from '../docsText';
import { CommentList, type NotifyState } from './CommentList';
import { CommentSheet, type HeadingsState } from './CommentSheet';
import { COMMENT_TEXT, commentOffer, destinationView, refusalSentence, type DestinationView } from './commentWords';
import { docMarkdownSource } from '../DocMarkdown';
import type { ExportBody } from '../exportBody';
import type { FileSlot } from '../useDocsVisit';

/** What the page head mounts in Page details (SC4.3): the action for the document it shows, when `commentOffer` offers it (a
 *  project's Markdown file the library reader shows whole), else nothing. One `DocComments` per document version: keyed by the
 *  pin, so a new version starts a new destination ask, list and headings job. */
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
  return <DocComments key={docListPinKey(file.pin)} project={p.project} pin={file.pin} source={source.text} place={p.place} open={p.open} />;
}

type Asking = { readonly s: 'asking' };
type To = { readonly programme: string; readonly coordinator: string };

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
  const [composing, setComposing] = useState(false);
  const [headings, setHeadings] = useState<HeadingsState>({ s: 'loading' });
  const [notify, setNotify] = useState<NotifyState>({});
  const noteId = useId();
  // What the asks read: the latest props, so an ask started by an effect or a tap never reads a stale pin.
  const latest = useRef(p);
  latest.current = p;
  const pinKey = docListPinKey(p.pin);
  const askSeq = useRef(0);
  const listSeq = useRef(0);
  const started = useRef(false);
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
  }, [p.open, p.project, pinKey, askDestination, readList]);

  // Going away: the headings job is aborted, and an answer still out for the destination or the list is dropped.
  useEffect(() => () => { abort.current?.abort(); askSeq.current += 1; listSeq.current += 1; }, []);

  // The job runs once per mount (the head mounts one per document version), and again on a later open after a failure.
  const startHeadings = (): void => {
    if (started.current && headings.s !== 'failed') return;
    started.current = true;
    const ac = new AbortController();
    abort.current = ac;
    setHeadings({ s: 'loading' });
    docsRunner.render(p.source, { budgetMs: DOCS_PARSE_BUDGET_MS(utf8Bytes(p.source)), headings: true, signal: ac.signal }).then(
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
        onClick={() => { if (ready) { startHeadings(); setComposing(true); } }}
      >
        {COMMENT_TEXT.action}
      </button>
      {dest.s === 'off' && <small id={noteId} className="docs-action-note">{dest.why}</small>}
      {composing && to !== null && (
        <CommentSheet
          project={p.project} pin={p.pin} headings={headings} place={p.place} to={to}
          onClose={() => setComposing(false)} onSent={() => { void readList(); }} onDestination={() => { void askDestination(); }}
          off={dest.s === 'off' ? dest.why : null}
        />
      )}
      <CommentList comments={rows} onNotify={(id) => { void onNotify(id); }} notifyState={notify} />
    </div>
  );
}
