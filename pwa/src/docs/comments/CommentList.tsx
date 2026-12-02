// The list of this console's comments on one document (section comments SC4.2; spec 2026-11-30 §3, §7). Ring L4: it draws the rows
// it is given and calls `onNotify`; every word and every choice (the labels, the sent line, whether Notify is offered) is
// `commentWords.ts`'s. A comment's text, its answer and its label are document and operator words, untrusted: each is drawn as a
// React text child and nothing else, no Markdown component and no raw HTML, so `**x**`, `<b>` and a fence read as typed.
import type { ReactNode } from 'react';
import { Button } from '@overlord/ui';
import type { DocCommentListRow } from '../../../../shared/docComments';
import { COMMENT_TEXT, commentWhen, listLabels, notifyOffered, sentLine } from './commentWords';

/** The comment's column: its parts one under another, a step apart. The composer's body wears it too. */
export const COMMENT_STACK = 'grid gap-[var(--sp-2)]';
/** A comment's or an answer's words: a note that keeps the writer's line breaks. */
const COMMENT_WORDS = 'docs-note whitespace-pre-wrap';

/** One row's Notify progress: busy while its call is out, and the sentence its last call left. */
export type NotifyState = Readonly<Record<number, { readonly busy: boolean; readonly said: string | null }>>;

/** The time a row's state began: Read at `readAt`, Answered at `answeredAt`, Queued at `at`. */
function stateTime(row: DocCommentListRow): number {
  if (row.state === 'answered') return row.answeredAt ?? row.at;
  if (row.state === 'read') return row.readAt ?? row.at;
  return row.at;
}

export function CommentList(p: {
  readonly comments: readonly DocCommentListRow[];
  readonly onNotify: (id: number) => void;
  readonly notifyState?: NotifyState;
  /** The clock the times are read against (a test passes its own). */
  readonly now?: number;
}): ReactNode {
  if (p.comments.length === 0) return null;
  const now = p.now ?? Date.now();
  const labels = listLabels(p.comments);
  return (
    <div className="docs-comment-list">
      <h3 className="docs-row-name">{COMMENT_TEXT.heading}</h3>
      <ul className={COMMENT_STACK}>
        {p.comments.map((row, i) => {
          const n = p.notifyState?.[row.id];
          return (
            <li key={row.id} className="grid gap-[var(--sp-1)]">
              <span className="docs-row-name">{labels[i]}</span>
              <span className="docs-row-note">{COMMENT_TEXT.states[row.state]}</span>
              <span className="docs-row-note">{commentWhen(stateTime(row), now)}</span>
              {row.state === 'queued' && <span className="docs-row-note">{sentLine(row)}</span>}
              {row.erasedAt !== null && <span className="docs-row-note">{COMMENT_TEXT.erased}</span>}
              {row.text !== null && <span className={COMMENT_WORDS}>{row.text}</span>}
              {row.answer !== null && <span className={COMMENT_WORDS}>{row.answer}</span>}
              {notifyOffered(row) && (
                <Button variant="ghost" size="fit" disabled={n?.busy === true} onClick={() => p.onNotify(row.id)}>
                  {COMMENT_TEXT.notify}
                </Button>
              )}
              {n?.said != null && <span className="docs-row-note" role="status">{n.said}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
